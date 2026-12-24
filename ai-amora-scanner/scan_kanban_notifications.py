"""Scan task-api: kanban board + notifications. Auth = Bearer JWT from auth.json."""
import json
import os
import sys

import requests

HOME = os.path.expanduser("~")
AUTH = os.path.join(HOME, "auth.json")
BASE = "https://task-api.erpsystempdam.com"


def headers():
    tok = json.load(open(AUTH))["token"]
    return {
        "Authorization": f"Bearer {tok}",
        "Accept": "application/json",
        "Origin": "https://task.erpsystempdam.com",
        "Referer": "https://task.erpsystempdam.com/kanban",
    }


def get(path, **params):
    r = requests.get(BASE + path, headers=headers(), params=params or None, timeout=30)
    r.raise_for_status()
    return r.json()


def scan_notifications(page_size=50, limit=500):
    items, page = [], 1
    while len(items) < limit:
        d = get("/notifications", page=page, page_size=page_size)["data"]
        batch = d.get("items", [])
        items.extend(batch)
        if len(batch) < page_size:
            break
        page += 1
    return items


def main():
    out = {}
    out["board"] = get("/tasks/board", mine="true")["data"]
    out["sprints"] = get("/tasks/board/sprints")["data"]
    out["categories"] = get("/tasks/categories")["data"]
    out["focus"] = get("/tasks/board/focus")["data"]
    out["unread"] = get("/notifications/unread-count")["data"]
    out["notifications"] = scan_notifications()

    path = os.path.join(HOME, "kanban_dump.json")
    json.dump(out, open(path, "w"), indent=1)

    cards = out["board"]
    by_status = {}
    for c in cards:
        by_status[c["status"]] = by_status.get(c["status"], 0) + 1
    by_prio = {}
    for c in cards:
        by_prio[c.get("priority")] = by_prio.get(c.get("priority"), 0) + 1

    print(f"cards={len(cards)} sprints={len(out['sprints'])} "
          f"categories={len(out['categories'])} notifications={len(out['notifications'])} "
          f"unread={out['unread']['unread_count']}")
    print("by status:", json.dumps(by_status, sort_keys=True))
    print("by priority:", json.dumps(by_prio, sort_keys=True))
    print("saved:", path)
    return out


if __name__ == "__main__":
    main()
