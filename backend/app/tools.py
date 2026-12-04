"""Tools the AI can call. Everything is locked inside the backend/workspace folder."""

import shlex
import subprocess
import sys
import time
from pathlib import Path

WORKSPACE = Path(__file__).resolve().parent.parent / "workspace"
WORKSPACE.mkdir(exist_ok=True)
TRASH = WORKSPACE / ".trash"

# Only these programs can be started by the AI
ALLOWED_COMMANDS = {"python", "python3", "node", "pytest"}
COMMAND_TIMEOUT = 30  # seconds
MAX_OUTPUT = 3000  # characters sent back to the model


class ToolError(Exception):
    """Any problem. The message goes back to the model so it can try again."""


def _safe_path(relative: str) -> Path:
    target = (WORKSPACE / relative).resolve()
    if target != WORKSPACE and WORKSPACE not in target.parents:
        raise ToolError(f"'{relative}' is outside the workspace and is not allowed.")
    return target


def list_all_files() -> list[str]:
    """All files in the workspace (used by the tool and by the frontend panel)."""
    out = []
    for p in sorted(WORKSPACE.rglob("*")):
        rel = p.relative_to(WORKSPACE)
        if p.is_file() and not any(
            part.startswith(".") or part == "__pycache__" for part in rel.parts
        ):
            out.append(rel.as_posix())
    return out


def list_files() -> str:
    files = list_all_files()
    return "\n".join(files) if files else "(the workspace is empty)"


def read_file(path: str) -> str:
    file = _safe_path(path)
    if not file.is_file():
        raise ToolError(f"File '{path}' does not exist.")
    text = file.read_text(encoding="utf-8", errors="replace")
    return text[:8000] if text else "(empty file)"


def write_file(path: str, content: str) -> str:
    file = _safe_path(path)
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(content, encoding="utf-8")
    return f"Saved {path} ({len(content)} characters)."


def replace_in_file(path: str, old_text: str, new_text: str) -> str:
    file = _safe_path(path)
    if not file.is_file():
        raise ToolError(f"File '{path}' does not exist.")
    text = file.read_text(encoding="utf-8")
    count = text.count(old_text)
    if count == 0:
        raise ToolError(
            "old_text was not found. Call read_file and copy the text exactly."
        )
    if count > 1:
        raise ToolError(
            f"old_text appears {count} times. Use a longer, unique piece of text."
        )
    file.write_text(text.replace(old_text, new_text), encoding="utf-8")
    return f"Edited {path}."


def delete_file(path: str) -> str:
    """Moves the file to workspace/.trash instead of erasing it, so it can be recovered."""
    file = _safe_path(path)
    if not file.is_file():
        raise ToolError(f"File '{path}' does not exist (only files can be deleted).")
    TRASH.mkdir(exist_ok=True)
    destination = TRASH / f"{int(time.time())}_{file.name}"
    file.rename(destination)
    return f"Deleted {path} (kept a recoverable copy in .trash)."


def run_command(command: str) -> str:
    try:
        parts = shlex.split(command)
    except ValueError as e:
        raise ToolError(f"Could not read the command: {e}")
    if not parts:
        raise ToolError("Empty command.")
    if parts[0] not in ALLOWED_COMMANDS:
        raise ToolError(
            f"'{parts[0]}' is not allowed. Allowed: {', '.join(sorted(ALLOWED_COMMANDS))}."
        )
    if parts[0] in ("python", "python3"):
        parts[0] = sys.executable  # use the same Python as the backend (the venv)
    try:
        result = subprocess.run(
            parts,
            cwd=WORKSPACE,
            capture_output=True,
            text=True,
            timeout=COMMAND_TIMEOUT,
            shell=False,
        )
    except subprocess.TimeoutExpired:
        raise ToolError(
            f"The command took longer than {COMMAND_TIMEOUT} seconds and was stopped."
        )
    except FileNotFoundError:
        raise ToolError(f"'{parts[0]}' is not installed on this computer.")
    return f"exit code: {result.returncode}\n{result.stdout}{result.stderr}"[
        :MAX_OUTPUT
    ]


TOOL_FUNCTIONS = {
    "list_files": list_files,
    "read_file": read_file,
    "write_file": write_file,
    "replace_in_file": replace_in_file,
    "delete_file": delete_file,
    "run_command": run_command,
}


def _tool(name: str, description: str, properties: dict, required: list[str]) -> dict:
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {
                "type": "object",
                "properties": properties,
                "required": required,
            },
        },
    }


_str = lambda d: {"type": "string", "description": d}  # noqa: E731

TOOL_SCHEMAS = [
    _tool("list_files", "List all files in the workspace.", {}, []),
    _tool(
        "read_file",
        "Read the full text of a file.",
        {"path": _str("File path, e.g. main.py")},
        ["path"],
    ),
    _tool(
        "write_file",
        "Create a new file, or overwrite a file completely, with the given content.",
        {
            "path": _str("File path, e.g. numbers.py"),
            "content": _str("The complete file content"),
        },
        ["path", "content"],
    ),
    _tool(
        "replace_in_file",
        "Change one exact piece of text inside an existing file.",
        {
            "path": _str("File path"),
            "old_text": _str("Exact text to replace"),
            "new_text": _str("New text"),
        },
        ["path", "old_text", "new_text"],
    ),
    _tool("delete_file", "Delete a file.", {"path": _str("File path")}, ["path"]),
    _tool(
        "run_command",
        "Run a program in the workspace, for example: python numbers.py",
        {"command": _str("The command, e.g. python numbers.py")},
        ["command"],
    ),
]


def execute_tool(name: str, arguments: dict) -> str:
    """Runs one tool. Never raises: errors become text the model can read."""
    func = TOOL_FUNCTIONS.get(name)
    if func is None:
        return f"ERROR: there is no tool called '{name}'."
    try:
        return func(**(arguments or {}))
    except ToolError as e:
        return f"ERROR: {e}"
    except TypeError as e:
        return f"ERROR: wrong arguments for {name}: {e}"
    except Exception as e:
        return f"ERROR: {type(e).__name__}: {e}"
