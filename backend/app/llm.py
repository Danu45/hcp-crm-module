"""
Thin wrapper around Groq's OpenAI-compatible chat completions endpoint.
gemma2-9b-it is the default: fast and cheap for the high-frequency field
extraction calls a rep is waiting on mid-conversation. llama-3.3-70b-versatile
is used as an escalation model when the small model's output can't be parsed
or comes back empty, per the design doc's model-routing strategy.
"""
import os
import json
import httpx

GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"


def _clean_json(text: str) -> dict:
    cleaned = text.replace("```json", "").replace("```", "").strip()
    return json.loads(cleaned)


async def call_llm(system_prompt: str, user_message: str, model: str = "gemma2-9b-it") -> dict:
    api_key = os.getenv("GROQ_API_KEY", "")
    if not api_key:
        raise RuntimeError(
            "GROQ_API_KEY is not set. Copy backend/.env.example to backend/.env "
            "and add your key from https://console.groq.com"
        )

    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            GROQ_API_URL,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_message},
                ],
                "temperature": 0.2,
                "max_tokens": 800,
            },
        )
        response.raise_for_status()
        data = response.json()
        text = data["choices"][0]["message"]["content"]

    try:
        return _clean_json(text)
    except json.JSONDecodeError:
        return {
            "action": "clarify",
            "updates": {},
            "trace": {},
            "reply": "Sorry, I had trouble understanding that — could you rephrase who, where, and when?",
        }
