"""Validate the standalone demo-course content; standard library only."""
import json
import re
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree

root = Path(__file__).resolve().parent
course = json.loads((root / "course.json").read_text(encoding="utf-8"))
assert course["schemaVersion"] == 1
assert course["language"] == "ru"
assert len(course["modules"]) >= 4
ids = set()
counts = Counter()
images = []


def unique(value):
    assert isinstance(value, str) and value and value not in ids, value
    ids.add(value)


def normalize(value):
    return " ".join(value.lower().replace("ё", "е").split())


unique(course["id"])
assert sorted(m["position"] for m in course["modules"]) == list(range(1, len(course["modules"]) + 1))
for module in course["modules"]:
    unique(module["id"])
    assert module["title"]
    assert 1 <= len(module["materials"]) <= 2
    items = [*module["materials"], module["test"]]
    assert sorted(i["position"] for i in items) == list(range(1, len(items) + 1))
    for material in module["materials"]:
        unique(material["id"])
        assert material["title"] and len(material["bodyMarkdown"]) > 300
        for alt, target in re.findall(r"!\[([^\]]*)\]\(([^)]+)\)", material["bodyMarkdown"]):
            assert alt and not target.startswith(("http:", "https:"))
            path = (root / target).resolve()
            assert path.is_relative_to(root) and path.is_file()
            ElementTree.parse(path)
            images.append(path)
    test = module["test"]
    unique(test["id"])
    assert 0 < test["passPercent"] <= 100
    assert test["maxAttempts"] >= 1 and test["timeLimitMinutes"] > 0
    assert test["questions"]
    for question in test["questions"]:
        unique(question["id"])
        kind = question["type"]
        counts[kind] += 1
        assert question["prompt"] and question["explanation"] and question["points"] > 0
        if kind in ("single_choice", "multiple_choice"):
            options = question["options"]
            option_ids = {o["id"] for o in options}
            assert len(option_ids) == len(options) >= 2 and all(o["text"] for o in options)
            if kind == "single_choice":
                assert question["correctOptionId"] in option_ids
            else:
                correct = question["correctOptionIds"]
                assert correct and len(set(correct)) == len(correct) and set(correct) <= option_ids
        elif kind == "text_answer":
            answers = [normalize(a) for a in question["acceptedAnswers"]]
            assert answers and all(answers) and len(answers) == len(set(answers))
        elif kind == "matching":
            left = {o["id"] for o in question["left"]}
            right = {o["id"] for o in question["right"]}
            pairs = question["correctPairs"]
            assert len(left) == len(question["left"]) == len(right) == len(question["right"]) == len(pairs)
            assert {p["leftId"] for p in pairs} == left
            assert {p["rightId"] for p in pairs} == right
            assert all(o["text"] for o in question["left"] + question["right"])
        else:
            raise AssertionError(f"Unknown type: {kind}")
assert set(counts) == {"single_choice", "multiple_choice", "text_answer", "matching"}
assert all(value >= 2 for value in counts.values())
assert images
titles = " ".join(m["title"].lower() for m in course["modules"])
assert all(topic in titles for topic in ("компьютер", "информации", "алгоритм", "логическ", "памяти"))
print(f"OK: {len(course['modules'])} modules, {sum(len(m['materials']) for m in course['modules'])} materials, {sum(counts.values())} questions, {dict(counts)}, {len(images)} image(s).")
