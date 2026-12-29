"""The terminal host again, in Python: `python3 docs/examples/terminal.py`. docs/your-own-host.md explains it."""
import json
import subprocess
from pathlib import Path

screen = subprocess.Popen(
    ["bun", str(Path(__file__).with_name("stdio.ts"))], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True
)
elements = {}
controls = []


def lines(id):
    element = elements[id]
    if element["style"].get("hidden"):
        return []
    if element["kind"] == "text":
        return [element["text"]]
    inside = [line for child in element["children"] for line in lines(child)]
    if element["kind"] != "pressable":
        return inside
    label = element["props"].get("label") or " ".join(inside)
    if element["props"].get("disabled"):
        return ["    " + label]
    controls.append(id)
    mark = {True: "[x] ", False: "[ ] "}.get(element["props"].get("selected"), "")
    return [f"{len(controls)}.  {mark}{label}"]


for message in screen.stdout:
    batch = json.loads(message)
    if batch.get("reset"):
        elements.clear()
    for element in batch["elements"]:
        elements[element["id"]] = element
    for id in batch["removed"]:
        del elements[id]
    controls.clear()
    print("\n" + "\n".join(lines(0)), flush=True)
    if not controls:
        continue
    try:
        number = int(input("\nPress a number: "))
        press = ["fire", controls[number - 1], "press", {}, batch["seq"]]
    except (EOFError, ValueError, IndexError):
        break
    screen.stdin.write(json.dumps(press) + "\n")
    screen.stdin.flush()
screen.terminate()
