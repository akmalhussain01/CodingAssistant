"""The agent loop: you speak -> model decides -> tools run -> model answers."""
import json

import ollama

from app.tools import TOOL_FUNCTIONS, TOOL_SCHEMAS, execute_tool

MODEL = "qwen2.5-coder:3b"
MAX_STEPS = 6        # the AI may use at most 6 tools per request
MAX_HISTORY = 20     # messages remembered (keeps the old laptop fast)

client = ollama.Client(host="http://localhost:11434")

SYSTEM_PROMPT = """You are an offline voice coding assistant. You work in a project folder (the workspace).
You can create, read, edit, delete and run files ONLY by calling the tools you were given.

Rules:
- When the user asks for code, call write_file to save it. Never paste code in your answer.
- To change an existing file, call read_file first, then replace_in_file (or write_file with the full new content).
- To delete a file, call delete_file.
- To run or print something, call run_command (for example: python numbers.py).
- The user speaks, so file names may be transcribed like "numbers dot py". Convert them to real names (numbers.py).
  If you are not sure which file is meant, call list_files first.
- Never say you did something unless a tool result confirms it. If a tool returns ERROR, fix it and try again.
- Your final answer is read aloud: 1 or 2 short plain sentences, no code, no JSON."""

NUDGE = ("You wrote code in your answer. Do not do tha                                                                                t. "
         "Call the write_file tool now to save it, then run_command if the user asked to run it.")

sessions: dict[str, list[dict]] = {}


def _trim(messages: list[dict]) -> list[dict]:
    """System prompt + recent messages, always starting at a user message."""
    recent = messages[1:][-MAX_HISTORY:]
    while recent and recent[0]["role"] != "user":
        recent = recent[1:]
    return [messages[0]] + recent


def _calls_from_text(content: str) -> list[dict]:
    """Small models often write tool calls as JSON *text* (one or several, even inside prose or
    ``` fences) instead of using the tool API. Find every JSON object that is a valid tool call."""
    decoder = json.JSONDecoder()
    calls: list[dict] = []
    i = 0
    while True:
        start = content.find("{", i)
        if start == -1:
            break
        try:
            obj, end = decoder.raw_decode(content, start)
        except ValueError:
            i = start + 1
            continue
        i = end
        if isinstance(obj, dict) and obj.get("name") in TOOL_FUNCTIONS:
            args = obj.get("arguments") or obj.get("parameters") or {}
            if isinstance(args, dict):
                calls.append({"name": obj["name"], "arguments": args})
    return calls


def llm_chat(messages: list[dict]) -> dict:
    """One call to the model. Returns the text and any tool calls it asked for."""
    response = client.chat(
        model=MODEL,
        messages=messages,
        tools=TOOL_SCHEMAS,
        options={"temperature": 0.1},   # low = more reliable tool use
    )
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
    messages = sessions.setdefault(session_id, [{"role": "system", "content": SYSTEM_PROMPT}])
    messages.append({"role": "user", "content": user_text})
    steps: list[dict] = []
    nudged = False

    for _ in range(MAX_STEPS):
        context = _trim(messages)
        reply = llm_chat(context)

        # The model pasted code instead of calling a tool: tell it once to use the tool.
        if not reply["tool_calls"] and not steps and not nudged and "```" in reply["content"]:
            nudged = True
            reply = llm_chat(context + [
                {"role": "assistant", "content": reply["content"]},
                {"role": "user", "content": NUDGE},
            ])

        if not reply["tool_calls"]:
            answer = reply["content"] or ("Done." if steps else "I did not understand. Please try again.")
            messages.append({"role": "assistant", "content": answer})
            return {"reply": answer, "steps": steps}

        messages.append({
            "role": "assistant",
            "content": reply["content"],
            "tool_calls": [{"function": {"name": c["name"], "arguments": c["arguments"]}}
                           for c in reply["tool_calls"]],
        })
        for call in reply["tool_calls"]:
            result = execute_tool(call["name"], call["arguments"])
            steps.append({"tool": call["name"], "arguments": call["arguments"], "result": result[:1500]})
            messages.append({"role": "tool", "tool_name": call["name"], "content": result})

    answer = "I stopped because it took too many steps. Please try a smaller request."
    messages.append({"role": "assistant", "content": answer})
    return {"reply": answer, "steps": steps}


def reset(session_id: str) -> None:
    sessions.pop(session_id, None)

    
# `tools.py`, `main.py` and the frontend do not change.

# **What changed**
# - The text parser now finds every tool call in the model's reply, including several lines, prose around them, and code fences.
# - The one-time correction when the model pastes code instead of using a tool.
# - A lower temperature (0.1) for steadier tool use.
# - The prompt now tells the model that spoken file names like "numbers dot py" mean `numbers.py`.

# **How to retest**
# 1. Stop the backend with `Ctrl+C` and start it again.
# 2. Click **New chat** in the page. Do this every time you restart the backend, because the old conversation holds the bad answers, and the model copies its own earlier mistakes.
# 3. Repeat your three tests in order: create and run, change to 1 to 5, delete.

# **If it still misbehaves**
# - A request now takes several model calls, so a slow CPU may need a minute or two.
# - If the model keeps getting it wrong, paste what it says. The usual next fix is a shorter, stricter prompt or trying the 7b model. The 3B model is the weak point here.