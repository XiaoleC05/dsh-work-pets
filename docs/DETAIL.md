![2.5D isometric office preview (code-generated placeholder art)](preview.png)

Version 0.4.0 renders a soft 2.5D room, desks, and clay-style placeholder animals with code. Six desks, a tea room, fitness corner, lounge, entrance, and a three-slot standby lobby are driven by real session state: agents walk the corridor graph to a desk or standby slot, are promoted from the queue when a desk frees up, work, wait, finish, and leave. The amenity zones are scenery and do not fabricate agent activity.

Below the stage sits the duty console: waiting/working/new-result counters, a searchable and filterable roster covering desks, standby and overflow, an in-memory recent activity feed, the detail card, and keyboard shortcut help opened with `?`. Both the stage and roster support roving keyboard focus and Esc focus restoration. The global `workPets.focusRoster` shortcut defaults to `Ctrl/Cmd + Shift + F` on desktop and `Ctrl/Cmd + Alt + F` on Web.

Final art replaces the placeholders without touching the renderer or state logic. Supply a backdrop, optional foreground, and actor clips as described in the [2.5D art contract](ART-CONTRACT.md).
