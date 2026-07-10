import React, { useState, useRef, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { updateField, applyUpdates, setComplianceFlag } from "../store/formSlice";
import { addMessage, setLoading } from "../store/chatSlice";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

const INTERACTION_TYPES = ["Meeting", "Call", "Email", "Conference", "Sample Drop"];

function sentimentColor(value) {
  const v = (value || "").toLowerCase();
  if (v.startsWith("pos")) return "#16A34A";
  if (v.startsWith("neg")) return "#DC2626";
  if (v.startsWith("neu")) return "#D97706";
  return "#9333EA";
}

export default function LogInteractionScreen() {
  const dispatch = useDispatch();
  const form = useSelector((s) => s.form.fields);
  const trace = useSelector((s) => s.form.trace);
  const justFilled = useSelector((s) => s.form.justFilled);
  const complianceFlag = useSelector((s) => s.form.complianceFlag);
  const messages = useSelector((s) => s.chat.messages);
  const loading = useSelector((s) => s.chat.loading);

  const [input, setInput] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(true);
  const [mode, setMode] = useState("chat"); // "chat" | "form", mobile toggle only
  const scrollRef = useRef(null);
  const recognitionRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, loading]);

  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceSupported(false);
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.lang = "en-US";
    recognitionRef.current = recognition;
    return () => {
      try {
        recognition.stop();
      } catch (e) {}
    };
  }, []);

  function toggleListening() {
    const recognition = recognitionRef.current;
    if (!recognition || loading) return;

    if (isListening) {
      recognition.stop();
      return;
    }

    let liveTranscript = "";

    recognition.onresult = (event) => {
      liveTranscript = "";
      for (let i = 0; i < event.results.length; i++) {
        liveTranscript += event.results[i][0].transcript;
      }
      setInput(liveTranscript);
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      let msg = "Voice input hit an error — you can type instead.";
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        msg =
          "Microphone access was blocked. Check your browser's site permissions for this page and allow the microphone, then try the mic button again.";
      } else if (event.error === "no-speech") {
        msg = "I didn't catch any speech — tap the mic and try again, a little closer to the microphone.";
      } else if (event.error === "network") {
        msg = "Voice recognition needs a network connection and couldn't reach it just now.";
      }
      dispatch(addMessage({ role: "assistant", text: msg }));
    };

    recognition.onend = () => {
      setIsListening(false);
      const finalText = liveTranscript.trim();
      if (finalText) handleSend(finalText);
    };

    setInput("");
    setIsListening(true);
    try {
      recognition.start();
    } catch (e) {
      setIsListening(false);
      dispatch(
        addMessage({
          role: "assistant",
          text: "Couldn't start the microphone — your browser may not support this here. You can type instead.",
        })
      );
    }
  }

  async function handleSend(overrideText) {
    const text = (overrideText !== undefined ? overrideText : input).trim();
    if (!text || loading) return;

    dispatch(addMessage({ role: "user", text }));
    setInput("");
    dispatch(setLoading(true));

    try {
      const response = await fetch(`${API_BASE}/api/assistant/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, form }),
      });

      if (!response.ok) {
        const errBody = await response.text();
        throw new Error(`API error ${response.status}: ${errBody.slice(0, 200)}`);
      }

      const data = await response.json();

      if (data.updates && Object.keys(data.updates).length > 0) {
        dispatch(applyUpdates({ updates: data.updates, trace: data.trace }));
      }
      dispatch(setComplianceFlag(data.complianceFlag || ""));
      dispatch(addMessage({ role: "assistant", text: data.reply || "Got it." }));
    } catch (err) {
      console.error("Assistant error:", err);
      dispatch(
        addMessage({
          role: "assistant",
          text: `I hit an error reaching the assistant service (${err.message || "unknown error"}). Make sure the backend is running on ${API_BASE} and GROQ_API_KEY is set, or fill the form manually on the left.`,
        })
      );
    } finally {
      dispatch(setLoading(false));
    }
  }

  const completedCount = Object.values(form).filter((v) => v && v.trim()).length;
  const totalFields = Object.keys(form).length;

  return (
    <div className="hcp-root">
      <style>{STYLES}</style>

      <div className="mode-toggle">
        <button className={`mode-btn ${mode === "form" ? "active" : ""}`} onClick={() => setMode("form")}>
          Form
        </button>
        <button className={`mode-btn ${mode === "chat" ? "active" : ""}`} onClick={() => setMode("chat")}>
          AI Assistant
        </button>
      </div>

      <div className="hcp-shell">
        {/* ---------------- FORM PANEL ---------------- */}
        <div className={`panel ${mode === "chat" ? "hide-mobile" : ""}`}>
          <div className="panel-header">
            <p className="eyebrow">HCP Module</p>
            <h2 className="panel-title">Log Interaction</h2>
            <div className="progress-row">
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${(completedCount / totalFields) * 100}%` }} />
              </div>
              <span className="progress-label">
                {completedCount}/{totalFields} fields
              </span>
            </div>
          </div>

          {complianceFlag && (
            <div className="compliance-banner">
              <span>⚠️</span>
              <span>
                <strong>Compliance check:</strong> {complianceFlag}
              </span>
            </div>
          )}

          <div className="form-body">
            <div className="field-row field-group">
              <div>
                <FieldLabel text="HCP Name" color="#2563EB" />
                <input
                  className={`field-input ${justFilled.hcpName ? "flash" : ""}`}
                  placeholder="Search or select HCP..."
                  value={form.hcpName}
                  onChange={(e) => dispatch(updateField({ key: "hcpName", value: e.target.value }))}
                />
                {trace.hcpName && <TraceChip text={trace.hcpName} />}
              </div>
              <div>
                <FieldLabel text="Interaction Type" color="#7C3AED" />
                <select
                  className={`field-select ${justFilled.interactionType ? "flash" : ""}`}
                  value={form.interactionType}
                  onChange={(e) => dispatch(updateField({ key: "interactionType", value: e.target.value }))}
                >
                  <option value="">Select type...</option>
                  {INTERACTION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field-row field-group">
              <div>
                <FieldLabel text="Date" color="#059669" />
                <input
                  type="date"
                  className={`field-input ${justFilled.date ? "flash" : ""}`}
                  value={form.date}
                  onChange={(e) => dispatch(updateField({ key: "date", value: e.target.value }))}
                />
              </div>
              <div>
                <FieldLabel text="Time" color="#0891B2" />
                <input
                  className={`field-input ${justFilled.time ? "flash" : ""}`}
                  placeholder="e.g. 7:00 AM"
                  value={form.time}
                  onChange={(e) => dispatch(updateField({ key: "time", value: e.target.value }))}
                />
              </div>
            </div>

            <div className="field-group">
              <FieldLabel text="Location" color="#DB2777" />
              <input
                className={`field-input ${justFilled.location ? "flash" : ""}`}
                placeholder="City / clinic / hospital"
                value={form.location}
                onChange={(e) => dispatch(updateField({ key: "location", value: e.target.value }))}
              />
              {trace.location && <TraceChip text={trace.location} />}
            </div>

            <div className="field-group">
              <FieldLabel text="Attendees" color="#0D9488" />
              <input
                className={`field-input ${justFilled.attendees ? "flash" : ""}`}
                placeholder="Enter names or search..."
                value={form.attendees}
                onChange={(e) => dispatch(updateField({ key: "attendees", value: e.target.value }))}
              />
            </div>

            <div className="field-group">
              <FieldLabel text="Topics Discussed" color="#4F46E5" />
              <textarea
                className={`field-textarea ${justFilled.topicsDiscussed ? "flash" : ""}`}
                placeholder="Enter key discussion points..."
                value={form.topicsDiscussed}
                onChange={(e) => dispatch(updateField({ key: "topicsDiscussed", value: e.target.value }))}
              />
              {trace.topicsDiscussed && <TraceChip text={trace.topicsDiscussed} />}
            </div>

            <div className="field-group">
              <FieldLabel text="Materials Shared / Samples Distributed" color="#16A34A" />
              <input
                className={`field-input ${justFilled.materialsShared ? "flash" : ""}`}
                placeholder="No materials added"
                value={form.materialsShared}
                onChange={(e) => dispatch(updateField({ key: "materialsShared", value: e.target.value }))}
              />
            </div>

            <div className="field-row field-group">
              <div>
                <FieldLabel text="HCP Sentiment" color={sentimentColor(form.sentiment)} />
                <input
                  className={`field-input ${justFilled.sentiment ? "flash" : ""}`}
                  placeholder="Positive / Neutral / Negative"
                  value={form.sentiment}
                  onChange={(e) => dispatch(updateField({ key: "sentiment", value: e.target.value }))}
                  style={
                    form.sentiment
                      ? { borderColor: sentimentColor(form.sentiment), color: sentimentColor(form.sentiment), fontWeight: 600 }
                      : undefined
                  }
                />
              </div>
              <div>
                <FieldLabel text="Suggested Follow-up" color="#9333EA" />
                <input
                  className={`field-input ${justFilled.followUpAction ? "flash" : ""}`}
                  placeholder="Next best action..."
                  value={form.followUpAction}
                  onChange={(e) => dispatch(updateField({ key: "followUpAction", value: e.target.value }))}
                />
              </div>
            </div>
          </div>
        </div>

        {/* ---------------- AI ASSISTANT PANEL ---------------- */}
        <div className={`panel ai-panel ${mode === "form" ? "hide-mobile" : ""}`}>
          <div className="panel-header">
            <span className="ai-badge">
              <span className="ai-dot" /> AI Assistant
            </span>
            <h2 className="panel-title" style={{ marginTop: 8 }}>
              Describe the visit
            </h2>
            <p className="ai-subtitle">One sentence in, a filled-out form out. Corrections work the same way.</p>
          </div>

          <div className="example-row">
            {[
              "Met Dr. Teja in Bengaluru today at 7am, went well",
              "Change the time to 8:30am",
              "Left 2 Prodo-X samples, she was neutral about it",
            ].map((ex) => (
              <span key={ex} className="example-chip" onClick={() => setInput(ex)}>
                {ex}
              </span>
            ))}
          </div>

          <div className="chat-scroll" ref={scrollRef}>
            {messages.map((m, i) => (
              <div key={i} className={`bubble ${m.role}`}>
                {m.text}
              </div>
            ))}
            {loading && (
              <div className="typing">
                <span />
                <span />
                <span />
              </div>
            )}
          </div>

          <div className="chat-input-row">
            {voiceSupported && (
              <button
                className={`mic-btn ${isListening ? "listening" : ""}`}
                onClick={toggleListening}
                disabled={loading}
                title={isListening ? "Stop listening" : "Speak to fill the form"}
                type="button"
              >
                {isListening ? <MicIcon /> : <MicIcon />}
              </button>
            )}
            <input
              className="chat-input"
              placeholder={isListening ? "Listening... speak now" : "Describe the interaction, or tap the mic..."}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSend();
              }}
              disabled={isListening}
            />
            <button className="send-btn" onClick={() => handleSend()} disabled={loading || !input.trim()}>
              {loading ? "···" : "Send"}
            </button>
          </div>
          {!voiceSupported && (
            <p className="voice-unsupported">
              Voice input isn't supported in this browser — try Chrome or Edge, or type instead.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function FieldLabel({ text, color }) {
  return (
    <label className="field-label">
      <span className="label-dot" style={{ background: color }} />
      {text}
    </label>
  );
}

function TraceChip({ text }) {
  return (
    <span className="trace-chip">
      <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
        <circle cx="5" cy="5" r="4.5" stroke="#7C3AED" />
        <path d="M3 5l1.5 1.5L7 3.5" stroke="#7C3AED" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      from: "{text}"
    </span>
  );
}

function MicIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
      <path d="M12 15a3 3 0 003-3V6a3 3 0 10-6 0v6a3 3 0 003 3z" fill="currentColor" />
      <path d="M19 11a7 7 0 01-14 0M12 19v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
    </svg>
  );
}

const STYLES = `
.hcp-root {
  font-family: 'Inter', -apple-system, sans-serif;
  background: linear-gradient(135deg, #F5F3FF 0%, #EEF4FF 40%, #ECFEFF 75%, #F0FDF9 100%);
  min-height: 100%;
  padding: 28px;
  color: #1C2536;
  box-sizing: border-box;
}
.hcp-shell {
  max-width: 1180px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  gap: 20px;
}
@media (max-width: 860px) {
  .hcp-shell { grid-template-columns: 1fr; }
}
.panel {
  background: #FFFFFF;
  border-radius: 16px;
  border: 1px solid #E2E7EF;
  box-shadow: 0 1px 2px rgba(20,30,50,0.04);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
}
.panel::before {
  content: "";
  position: absolute;
  top: 0; left: 0; right: 0;
  height: 4px;
  background: linear-gradient(90deg, #6366F1, #06B6D4, #10B981, #F59E0B);
}
.panel-header {
  padding: 26px 26px 16px;
  border-bottom: 1px solid #EEF1F5;
  background: linear-gradient(120deg, #F5F3FF 0%, #ECFEFF 100%);
}
.eyebrow {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: #6D28D9;
  background: #EDE4FF;
  padding: 4px 11px;
  border-radius: 20px;
  margin: 0 0 10px;
}
.panel-title {
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.01em;
  margin: 0;
  color: #10182B;
}
.progress-row { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
.progress-track { flex: 1; height: 6px; border-radius: 4px; background: #EEF1F5; overflow: hidden; }
.progress-fill { height: 100%; background: linear-gradient(90deg,#6366F1,#06B6D4,#10B981); transition: width 0.5s cubic-bezier(.4,0,.2,1); }
.progress-label { font-size: 12px; font-weight: 600; color: #5B6B8C; white-space: nowrap; }
.form-body { padding: 20px 26px 26px; overflow-y: auto; }
.field-group { margin-bottom: 18px; }
.field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.field-label { display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; color: #47536B; margin-bottom: 6px; }
.label-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
.field-input, .field-textarea, .field-select {
  width: 100%; box-sizing: border-box; border: 1px solid #DCE1EA; border-radius: 10px;
  padding: 10px 12px; font-family: inherit; font-size: 14px; color: #1C2536;
  background: #FBFCFD; outline: none; transition: border-color 0.15s, background 0.6s;
}
.field-input:focus, .field-textarea:focus, .field-select:focus {
  border-color: #6366F1; background: #FFFFFF; box-shadow: 0 0 0 3px rgba(99,102,241,0.12);
}
.field-textarea { resize: vertical; min-height: 76px; line-height: 1.5; }
.flash { background: #ECFDF5 !important; border-color: #10B981 !important; box-shadow: 0 0 0 3px rgba(16,185,129,0.14) !important; }
.trace-chip {
  display: inline-flex; align-items: center; gap: 5px; margin-top: 5px; font-size: 11px;
  color: #7C3AED; background: #F3EBFF; border-radius: 20px; padding: 3px 9px;
}
.compliance-banner {
  margin: 0 26px 18px; padding: 12px 14px; border-radius: 10px; background: #FFF6E9;
  border: 1px solid #F3D9A8; color: #8A5A00; font-size: 13px; font-weight: 500;
  display: flex; gap: 8px; align-items: flex-start;
}
.ai-panel { background: linear-gradient(165deg, #1E1B4B 0%, #312E81 42%, #0F172A 100%); color: #E7ECF5; }
.ai-panel .panel-header { border-bottom: 1px solid #322F5E; background: rgba(255,255,255,0.03); }
.ai-badge {
  display: inline-flex; align-items: center; gap: 7px; font-size: 11px; font-weight: 700;
  letter-spacing: 0.07em; text-transform: uppercase;
  background: linear-gradient(90deg,#5EEAD4,#A78BFA); -webkit-background-clip: text; background-clip: text; color: transparent;
}
.ai-dot { width: 7px; height: 7px; border-radius: 50%; background: #2DD4BF; box-shadow: 0 0 0 3px rgba(45,212,191,0.25); }
.ai-panel .panel-title { color: #F4F7FB; font-size: 18px; }
.ai-subtitle { color: #8B96AE; font-size: 13px; margin-top: 6px; }
.chat-scroll { flex: 1; overflow-y: auto; padding: 18px 22px; display: flex; flex-direction: column; gap: 12px; }
.bubble { max-width: 88%; padding: 11px 14px; border-radius: 14px; font-size: 13.5px; line-height: 1.5; }
.bubble.assistant { background: rgba(255,255,255,0.06); border: 1px solid rgba(167,139,250,0.25); color: #E0E4F5; align-self: flex-start; border-bottom-left-radius: 4px; }
.bubble.user { background: linear-gradient(120deg, #2DD4BF, #38BDF8); color: #052E2B; align-self: flex-end; border-bottom-right-radius: 4px; font-weight: 600; }
.typing { align-self: flex-start; display: flex; gap: 4px; padding: 12px 14px; background: rgba(255,255,255,0.06); border: 1px solid rgba(167,139,250,0.25); border-radius: 14px; border-bottom-left-radius: 4px; }
.typing span { width: 6px; height: 6px; border-radius: 50%; background: #A78BFA; animation: bounce 1.1s infinite ease-in-out; }
.typing span:nth-child(2) { animation-delay: 0.15s; }
.typing span:nth-child(3) { animation-delay: 0.3s; }
@keyframes bounce { 0%,80%,100% { transform: translateY(0); opacity: 0.5; } 40% { transform: translateY(-4px); opacity: 1; } }
.chat-input-row { display: flex; gap: 8px; padding: 14px 18px 18px; border-top: 1px solid #1F2A44; }
.chat-input {
  flex: 1; background: rgba(255,255,255,0.06); border: 1px solid rgba(167,139,250,0.3); border-radius: 12px;
  padding: 11px 14px; color: #F0F3FA; font-family: inherit; font-size: 13.5px; outline: none;
}
.chat-input::placeholder { color: #9AA3C4; }
.chat-input:focus { border-color: #5EEAD4; }
.chat-input:disabled { opacity: 0.6; }
.send-btn {
  background: linear-gradient(120deg, #2DD4BF, #6366F1); color: #ffffff; border: none; border-radius: 12px;
  padding: 0 18px; font-weight: 700; font-size: 13px; cursor: pointer; transition: filter 0.15s, opacity 0.15s;
}
.send-btn:hover { filter: brightness(1.08); }
.send-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.mic-btn {
  position: relative; width: 42px; height: 42px; flex-shrink: 0; border-radius: 12px; border: none;
  cursor: pointer; display: flex; align-items: center; justify-content: center; color: #fff;
  background: linear-gradient(135deg, #A855F7, #EC4899); transition: filter 0.15s, transform 0.15s;
}
.mic-btn:hover { filter: brightness(1.1); transform: translateY(-1px); }
.mic-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.mic-btn.listening { background: linear-gradient(135deg, #F43F5E, #F97316); animation: mic-pulse 1.3s infinite; }
@keyframes mic-pulse {
  0% { box-shadow: 0 0 0 0 rgba(244,63,94,0.55); }
  70% { box-shadow: 0 0 0 10px rgba(244,63,94,0); }
  100% { box-shadow: 0 0 0 0 rgba(244,63,94,0); }
}
.voice-unsupported { margin: 0 18px 14px; font-size: 11.5px; color: #8B96AE; }
.example-row { padding: 0 22px 12px; display: flex; flex-wrap: wrap; gap: 6px; }
.example-chip {
  font-size: 11.5px; color: #C9D0EA; background: rgba(255,255,255,0.06); border: 1px solid rgba(167,139,250,0.3);
  border-radius: 20px; padding: 5px 10px; cursor: pointer;
}
.example-chip:nth-child(1) { border-color: rgba(94,234,212,0.4); }
.example-chip:nth-child(2) { border-color: rgba(251,191,36,0.4); }
.example-chip:nth-child(3) { border-color: rgba(244,114,182,0.4); }
.example-chip:hover { filter: brightness(1.3); color: #FFFFFF; }
.mode-toggle { display: none; }
@media (max-width: 860px) {
  .mode-toggle { display: flex; gap: 6px; margin-bottom: 14px; background: #FFFFFF; border: 1px solid #E2E7EF; border-radius: 12px; padding: 4px; }
  .mode-btn { flex: 1; border: none; background: transparent; padding: 8px; border-radius: 9px; font-family: inherit; font-weight: 600; font-size: 13px; color: #5B6B8C; cursor: pointer; }
  .mode-btn.active { background: linear-gradient(120deg,#6366F1,#06B6D4); color: #fff; }
  .panel.hide-mobile { display: none; }
}
`;
