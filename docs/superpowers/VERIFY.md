# Manual End-to-End Verification Checklist

**Status:** PENDING USER VERIFICATION

These steps cannot be completed in the build/test environment because
`@opentui/*` runtime types are only available inside the opencode binary.
The steps below are for the user to execute against a real opencode 1.17+
installation.

---

## Prerequisites

- opencode CLI version 1.17+ installed (`opencode --version`)
- A working opencode config with at least one provider configured
- This plugin directory available locally

## Install

```bash
# Global install (available in all projects)
ln -s /path/to/opencode-recom ~/.config/opencode/plugin/opencode-coach

# OR project install
ln -s /path/to/opencode-recom .opencode/plugin/opencode-coach
```

Restart opencode.

---

## Step-by-step checklist

- [ ] **1. Plugin loads without errors**
  - Start opencode.
  - Confirm no startup error or crash related to `opencode-coach`.
  - Check opencode logs for any "opencode-coach" warning entries.

- [ ] **2. Sidebar shows "Coach" section**
  - Open a session.
  - Confirm that the sidebar contains a "Coach" title section.
  - Confirm the sidebar_content shows: "No coaching tips yet. Keep working — tips appear after each turn."

- [ ] **3. Tips appear after a real turn**
  - Send a user message and wait for the assistant to reply.
  - Wait a few seconds for the session to go idle.
  - Confirm the sidebar Coach section updates with at least one tip.
  - Verify tip format: `[Category] Title` headline, detail text, and optional "why: ..." evidence line.

- [ ] **4. No throwaway session in session picker**
  - Open the session list (default key: `s` or via command palette).
  - Confirm no "coach-analysis" session appears in the list.
  - (The child session is created and deleted within the same idle cycle.)

- [ ] **5. User conversation is never interrupted**
  - Confirm you can send messages normally while the coach is active.
  - Confirm no pop-ups, prompts, or interruptions occur during analysis.

- [ ] **6. Tips deduplicate across turns**
  - Complete several turns on the same topic.
  - Confirm the same tip does not appear multiple times in the panel.

- [ ] **7. Config options work**
  - Set `"enabled": false` in plugin options and confirm no tips appear.
  - Set `"maxItems": 2` and confirm at most 2 tips appear.
  - Set `"categories": ["prompting"]` and confirm only Prompting tips appear.

- [ ] **8. Plugin disables gracefully when provider is unavailable**
  - Temporarily remove all providers from opencode config.
  - Confirm coach silently returns no tips (no crash, no visible error).

---

## Result

| Step | Status | Notes |
| --- | --- | --- |
| 1. Plugin loads | | |
| 2. Sidebar visible | | |
| 3. Tips appear | | |
| 4. No throwaway session | | |
| 5. No interruption | | |
| 6. Deduplication | | |
| 7. Config options | | |
| 8. Graceful disable | | |

Record your results here and commit the update.
