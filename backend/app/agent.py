"""The agent loop: you speak -> model decides -> tools run -> model answers."""

import json
import re

import ollama

from app.tools import TOOL_FUNCTIONS, TOOL_SCHEMAS, execute_tool

MODEL = "qwen2.5-coder:3b"
MAX_STEPS = 6  # the AI may use at most 6 tools per request
MAX_HISTORY = 20  # messages remembered (keeps the old laptop fast)

client = ollama.Client(host="http://localhost:11434")

SYSTEM_PROMPT = """You are an offline voice coding assistant. You work in a project folder (the workspace).
You can create, read, edit, delete and run files ONLY by calling the tools you were given.

Rules:
- When the user asks for code, call write_file to save it. Do not just paste code in your answer.
- To change an existing file, call read_file first, then replace_in_file (or write_file with the full new content).
- To delete a file, call delete_file.
- If the user asks you to run or print something, call run_command (for example: python numbers.py).
- Never say you did something unless a tool result confirms it. If a tool returns ERROR, fix it and try again.
- Your final answer is read aloud: 1 or 2 short plain sentences, no code blocks."""

sessions: dict[str, list[dict]] = {}


def _trim(messages: list[dict]) -> list[dict]:
    """System prompt + recent messages, always starting at a user message."""
    recent = messages[1:][-MAX_HISTORY:]
    while recent and recent[0]["role"] != "user":
        recent = recent[1:]
    return [messages[0]] + recent


def _calls_from_text(content: str) -> list[dict]:
    """Small models sometimes write the tool call as JSON text instead of using the tool API."""
    text = re.sub(r"</?tool_call>", "", content).strip()
    text = re.sub(r"^```(?:json)?|```$", "", text, flags=re.MULTILINE).strip()
    try:
        data = json.loads(text)
    except ValueError:
        return []
    items = data if isinstance(data, list) else [data]
    calls = []
    for item in items:
        if isinstance(item, dict) and item.get("name") in TOOL_FUNCTIONS:
            args = item.get("arguments") or item.get("parameters") or {}
            if isinstance(args, dict):
                calls.append({"name": item["name"], "arguments": args})
    return calls


def llm_chat(messages: list[dict]) -> dict:
    """One call to the model. Returns the text and any tool calls it asked for."""
    response = client.chat(model=MODEL, messages=messages, tools=TOOL_SCHEMAS)
    msg = response.message
    content = (msg.content or "").strip()
    calls = [
        {"name": tc.function.name, "arguments": dict(tc.function.arguments or {})}
        for tc in (msg.tool_calls or [])
    ]
    if not calls and content:
        calls = _calls_from_text(content)
        if calls:
            content = ""
    return {"content": content, "tool_calls": calls}


def run_agent(session_id: str, user_text: str) -> dict:
    messages = sessions.setdefault(
        session_id, [{"role": "system", "content": SYSTEM_PROMPT}]
    )
    messages.append({"role": "user", "content": user_text})
    steps: list[dict] = []

    for _ in range(MAX_STEPS):
        reply = llm_chat(_trim(messages))

        if not reply["tool_calls"]:
            answer = reply["content"] or (
                "Done." if steps else "I did not understand. Please try again."
            )
            messages.append({"role": "assistant", "content": answer})
            return {"reply": answer, "steps": steps}

        messages.append(
            {
                "role": "assistant",
                "content": reply["content"],
                "tool_calls": [
                    {"function": {"name": c["name"], "arguments": c["arguments"]}}
                    for c in reply["tool_calls"]
                ],
            }
        )
        for call in reply["tool_calls"]:
            result = execute_tool(call["name"], call["arguments"])
            steps.append(
                {
                    "tool": call["name"],
                    "arguments": call["arguments"],
                    "result": result[:1500],
                }
            )
            messages.append(
                {"role": "tool", "tool_name": call["name"], "content": result}
            )

    answer = "I stopped because it took too many steps. Please try a smaller request."
    messages.append({"role": "assistant", "content": answer})
    return {"reply": answer, "steps": steps}


def reset(session_id: str) -> None:
    sessions.pop(session_id, None)
