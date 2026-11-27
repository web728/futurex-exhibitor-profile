# UI/UX Refinement Report (Phase 2)

## Navigation and modules (exhibitor portal)
Dashboard · Company Profile · Stall Details · *Exhibitor Forms:* Directory and Marketing, Fascia Name (shell only), Furniture and Fittings, Power Requirements, Stall Design and Fabricator Registration (bare only), Machinery & Equipment, Exhibitor Badges, Stall Possession Authorization · *On Site:* Material Entry Pass, Temporary Material Removal Pass, Exit Gate Pass, Documents · *Information:* Notifications, Exhibition Schedule, Service Partners, Help and Support.

New pages: `/portal/stall`, `/portal/passes/entry|removal|exit`, `/portal/schedule`, `/portal/services`. `/portal/passes` redirects to the entry pass. Navigation labels wrap instead of truncating.

## Renamed (display labels only; database keys unchanged)
| Before | After |
|---|---|
| Company & stall | Company Profile + Stall Details |
| Directory & marketing | Directory and Marketing |
| Furniture & fittings | Furniture and Fittings |
| Power requirement | Power Requirements |
| Stand design & fabricator | Stall Design and Fabricator Registration |
| Machinery & live demo | Machinery & Equipment |
| Possession authorisation | Stall Possession Authorization |
| Material entry pass / Temporary goods removal pass / Exit pass | Material Entry Pass / Temporary Material Removal Pass / Exit Gate Pass |
| Support & venue | Exhibition Schedule, Service Partners, Help and Support |
| Overview (admin) | Dashboard |

"Badge and Title": no such label existed; badge fields remain *Full Name* and *Designation*.

## Visual changes
- Sidebar Futurex logo 32 → 40 px tall (+25%), aspect ratio preserved, desktop and mobile drawer.
- Title Case for navigation, headings, labels, buttons, table headers, report titles; American spelling (organizer, authorization).
- Anton used only for page titles and the stall number; Montserrat elsewhere.
- Page eyebrows removed except where they give context (breadcrumbs).
- Dashboard: exhibition facts strip, Progress / Stall / Upcoming Deadlines, form quick-access grid, Announcements.
- Read-only stall fields use a filled, borderless state plus a "Confirmed" badge instead of explanatory text.
- Documents shown as a table: name, number, status, issue date, View, Download.
- Furniture: per-item image disclaimers removed; one "Images are representative." note.
- Verified at desktop (1366×900), tablet (iPad Mini) and mobile (Pixel 7) in E2E.
