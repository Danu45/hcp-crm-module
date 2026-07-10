"""
LangGraph agent for the Log Interaction screen.

Nodes:
  resolve_hcp       -> checks the mock HCP database for an ambiguous name match
                       and short-circuits to a clarifying question if needed.
  extract_entities  -> calls the LLM to turn free text into a structured
                       field patch (this IS the Log Interaction / Edit
                       Interaction tool logic from the design doc — the same
                       node handles both, since editing is just a patch
                       against a non-empty current form).
  compliance_check  -> a lightweight keyword screen for off-label language,
                       standing in for the fuller Compliance & Sentiment
                       Analyzer tool.
  compose_reply     -> terminal node, just passes the reply through.
"""
import json
from typing import TypedDict, Dict, Any

from langgraph.graph import StateGraph, END

from .llm import call_llm
from .mock_data import find_hcp_candidates

EXTRACTION_SYSTEM_PROMPT = """You are the field-agent extraction layer inside a LangGraph-orchestrated pharma CRM.
Your one job: read a field rep's free-text message (a fresh interaction description, a correction/edit
to the current form, or an answer to a clarifying question) and translate it into structured updates to
a "Log HCP Interaction" form.

Current form state (JSON): {current_form}

Form schema fields you may set, each a plain string (attendees and materialsShared are comma-separated strings):
hcpName, interactionType (one of: Meeting, Call, Email, Conference, Sample Drop), date (YYYY-MM-DD),
time (h:mm AM/PM), location, attendees, topicsDiscussed, materialsShared, sentiment (Positive, Neutral, or
Negative — infer from tone/wording if the rep describes how it went), followUpAction (a short, concrete
next-best-action suggestion).

Rules:
- Only include keys in "updates" that you are actually setting or changing this turn.
- If the message mentions discussing a drug for a use not approved / "off-label", set a field called
  complianceFlag to a short warning string; otherwise omit complianceFlag.
- For every field you set in "updates", also add an entry in "trace" with the same key, giving the short
  phrase from the rep's message that justifies it.
- "reply" is a short, warm, professional one- or two-sentence message back to the rep confirming what you
  filled in.
- Respond with ONLY raw JSON, no markdown fences, no commentary. Shape exactly:
{{"action": "fill", "updates": {{...}}, "trace": {{...}}, "complianceFlag": "..." (optional), "reply": "..."}}"""


class AgentState(TypedDict, total=False):
    form: Dict[str, Any]
    message: str
    action: str
    updates: Dict[str, Any]
    trace: Dict[str, Any]
    complianceFlag: str
    reply: str
    pending_clarification: bool


def resolve_hcp_node(state: AgentState) -> AgentState:
    candidates = find_hcp_candidates(state["message"])
    if len(candidates) > 1:
        names = "; ".join(f"{c['name']} ({c['clinic']}, {c['territory']})" for c in candidates)
        state["pending_clarification"] = True
        state["action"] = "clarify"
        state["updates"] = {}
        state["trace"] = {}
        state["complianceFlag"] = ""
        state["reply"] = f"I found more than one match for that name — did you mean: {names}? Let me know which one."
    else:
        state["pending_clarification"] = False
    return state


async def extract_entities_node(state: AgentState) -> AgentState:
    system_prompt = EXTRACTION_SYSTEM_PROMPT.replace(
        "{current_form}", json.dumps(state.get("form", {}))
    )
    result = await call_llm(system_prompt, state["message"], model="gemma2-9b-it")

    # Escalate to the larger model if the small model came back empty-handed
    # on what looks like a substantive message.
    if not result.get("updates") and len(state["message"].split()) > 4:
        result = await call_llm(system_prompt, state["message"], model="llama-3.3-70b-versatile")

    state["action"] = result.get("action", "fill")
    state["updates"] = result.get("updates", {})
    state["trace"] = result.get("trace", {})
    state["complianceFlag"] = result.get("complianceFlag", "")
    state["reply"] = result.get("reply", "Got it.")
    return state


def compliance_check_node(state: AgentState) -> AgentState:
    blob = " ".join(str(v) for v in state.get("updates", {}).values()).lower()
    if ("off-label" in blob or "off label" in blob) and not state.get("complianceFlag"):
        state["complianceFlag"] = "Off-label language detected — please review before submitting."
    return state


def compose_reply_node(state: AgentState) -> AgentState:
    return state


def route_after_resolve(state: AgentState) -> str:
    return "compose_reply" if state.get("pending_clarification") else "extract_entities"


def build_graph():
    graph = StateGraph(AgentState)
    graph.add_node("resolve_hcp", resolve_hcp_node)
    graph.add_node("extract_entities", extract_entities_node)
    graph.add_node("compliance_check", compliance_check_node)
    graph.add_node("compose_reply", compose_reply_node)

    graph.set_entry_point("resolve_hcp")
    graph.add_conditional_edges(
        "resolve_hcp",
        route_after_resolve,
        {"compose_reply": "compose_reply", "extract_entities": "extract_entities"},
    )
    graph.add_edge("extract_entities", "compliance_check")
    graph.add_edge("compliance_check", "compose_reply")
    graph.add_edge("compose_reply", END)
    return graph.compile()


_agent = build_graph()


async def run_agent(message: str, form: Dict[str, Any]) -> Dict[str, Any]:
    initial_state: AgentState = {"form": form, "message": message}
    final_state = await _agent.ainvoke(initial_state)
    return {
        "action": final_state.get("action", "fill"),
        "updates": final_state.get("updates", {}),
        "trace": final_state.get("trace", {}),
        "complianceFlag": final_state.get("complianceFlag", ""),
        "reply": final_state.get("reply", "Got it."),
    }
