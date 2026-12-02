#!/usr/bin/env python3
"""Line-oriented bridge to an interactive lldb process over a pty.

The Node side sends one JSON request per line. lldb prints `(lldb) ` when it
is ready for another command; the bridge synchronizes on a new prompt rather
than on a Python sentinel, because lldb resolves breakpoints and symbols on
other threads while a command is still running.
"""

import fcntl
import json
import os
import pty
import re
import select
import signal
import struct
import subprocess
import sys
import termios
import time

ANSI = re.compile(r"\x1b\[[0-9;?]*[a-zA-Z]")
PROGRESS = re.compile(r"\x1b7.*?\x1b8", re.DOTALL)
PROMPT = re.compile(r"\(lldb\)")


def clean(text):
    text = PROGRESS.sub("", text)
    text = ANSI.sub("", text)
    text = text.replace("\x1b7", "").replace("\x1b8", "").replace("\r", "")
    text = text.replace("\x03", "")
    lines = [
        line.rstrip()
        for line in text.split("\n")
        if "(lldb)" not in line and line.strip()
    ]
    return "\n".join(lines)


master, slave = pty.openpty()
try:
    attrs = termios.tcgetattr(slave)
    attrs[3] &= ~termios.ECHO
    termios.tcsetattr(slave, termios.TCSANOW, attrs)
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 60, 240, 0, 0))
except OSError:
    pass

process = subprocess.Popen(
    ["xcrun", "lldb", "--no-lldbinit"],
    stdin=slave,
    stdout=slave,
    stderr=slave,
    preexec_fn=os.setsid,
    close_fds=True,
)
os.close(slave)
buffer = ""


def drain(timeout=0.1):
    global buffer
    ready, _, _ = select.select([master], [], [], timeout)
    if master not in ready:
        return False
    try:
        chunk = os.read(master, 65536)
    except OSError:
        return False
    if not chunk:
        return False
    buffer += chunk.decode("utf-8", "replace")
    return True


def prompts():
    return len(PROMPT.findall(buffer))


def wait_for_prompt(timeout, before=0):
    """Waits for a prompt newer than `before`, then for a short quiet period."""
    global buffer
    deadline = time.time() + timeout
    seen = False
    last_size = -1
    quiet_since = None
    while time.time() < deadline:
        drain(0.1)
        if prompts() > before:
            seen = True
        if seen:
            size = len(buffer)
            if size == last_size:
                if quiet_since is None:
                    quiet_since = time.time()
                elif time.time() - quiet_since >= 0.3:
                    break
            else:
                quiet_since = None
                last_size = size
        if process.poll() is not None:
            break
    output = buffer
    buffer = ""
    return output, not seen


def write_command(command):
    os.write(master, (command + "\n").encode())


def respond(request, output, timed_out=False, error=None):
    text = clean(output)
    command = request.get("command", "")
    if command:
        lines = text.split("\n")
        if lines and lines[0].strip() == command.strip():
            text = "\n".join(lines[1:])
    message = {
        "id": request.get("id"),
        "output": text,
        "timedOut": timed_out,
    }
    if error is not None:
        message["error"] = error
    if process.poll() is not None:
        message["exited"] = True
    print(json.dumps(message), flush=True)


# Consume the initial prompt and disable eager symbol preloading. Attach then
# stays responsive even for apps with many frameworks.
drain(0.5)
if prompts() > 0:
    buffer = ""
else:
    wait_for_prompt(15)
    buffer = ""
try:
    write_command("settings set target.preload-symbols false")
    wait_for_prompt(15)
except OSError:
    pass
print(json.dumps({"ready": process.poll() is None}), flush=True)

for line in sys.stdin:
    try:
        request = json.loads(line)
    except json.JSONDecodeError:
        continue
    command = request.get("command", "")
    if command == "__quit__":
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except OSError:
            pass
        respond(request, "")
        break
    if command == "__interrupt__":
        try:
            write_command("process interrupt")
        except OSError:
            respond(request, "", error="lldb is not running")
            continue
        output, timed_out = wait_for_prompt(request.get("timeout", 15))
        respond(request, output, timed_out)
        continue
    if command == "__poll__":
        drain(0.15)
        output = buffer
        buffer = ""
        respond(request, output)
        continue
    if command == "__wait__":
        pattern = request.get("pattern", "")
        timeout = request.get("timeout", 60)
        deadline = time.time() + timeout
        matched = False
        while time.time() < deadline:
            drain(0.1)
            if pattern and re.search(pattern, buffer):
                matched = True
                break
            if process.poll() is not None:
                break
        if matched:
            # Let the attach progress UI finish before handing control back.
            time.sleep(0.5)
            drain(0.5)
        output = buffer
        buffer = ""
        respond(request, output, not matched)
        continue
    if process.poll() is not None:
        respond(request, "", error="lldb has exited")
        continue
    try:
        write_command(command)
    except OSError as error:
        respond(request, "", error=str(error))
        continue
    if request.get("wait", True):
        output, timed_out = wait_for_prompt(request.get("timeout", 30))
        if output.lstrip().startswith(command):
            output = output.lstrip()[len(command) :]
        respond(request, output, timed_out)
    else:
        time.sleep(0.3)
        drain(0.25)
        output = buffer
        buffer = ""
        respond(request, output)

try:
    os.close(master)
except OSError:
    pass
