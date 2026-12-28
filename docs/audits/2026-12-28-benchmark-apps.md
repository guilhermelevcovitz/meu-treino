# Mobile UX/UI Patterns Benchmark for a Small Android Workout-Tracking App

**Scope:** routines, workout logging (sets/reps/weight), weight chart, activity history, calendar.
**Apps benchmarked (17):** 6 fitness — Hevy, Strong, Strava, Fitbod, Nike Training Club (NTC), MyFitnessPal; 11 cross-segment — Revolut (finance), Robinhood (finance/charts), Spotify (music), WhatsApp (messaging), Instagram (social), Uber Eats (food delivery), Airbnb (travel), Notion (productivity/notes), Amazon (e-commerce), Google Maps (maps), Duolingo (education), Gmail (email/productivity), Apple Health (health). That is 12 cross-segment counting Apple Health/Gmail separately.
**Method / confidence:** `index` only — official help/design pages, design-system docs, and reputable teardowns/screenshot descriptions read 2026-12-28. No app was installed or verified live; exact pixel values are given only where a design system or teardown states them, and are labelled as such. Patterns that are universally observable in store screenshots are described qualitatively (light/heavy, placement) rather than with invented measurements.

Dimension key used per app: **1** Overflow/details · **2** Back · **3** Date-range · **4** Charts · **5** Primary vs destructive in a focused task · **6** Info/tooltip · **7** Casing · **8** List/table density · **9** Section-header action · **10** Segmented/toggle clarity.

---

## Platform baselines (read these first — they resolve most arguments)

### Material Design 3 (Android — the target platform)
- **Lists:** one/two/three-line items; leading slot (avatar/icon/media), content slot (label + supporting text, must be widest), trailing slot (icon, icon-button, switch, trailing text). Target ≥48×48dp; label left padding 16dp; trailing right padding 24dp (baseline); inset dividers. A list item can expand, or be swiped to reveal actions. Multi-action items = one primary action + secondary actions in the trailing slot — i.e. the row tap and the ⋮ are separate targets, never nested ambiguously. https://m3.material.io/components/lists/specs
- **Menus vs bottom sheets:** a menu is a temporary anchored surface (48dp items, 24dp icons); a *modal bottom sheet* is the recommended alternative to an inline menu on mobile "especially when offering a long list of action items, or when items require longer descriptions and icons", triggered by e.g. an overflow icon, dismissed by scrim tap, swipe-down, or close affordance, initially capped at 50% screen height. https://m3.material.io/components/bottom-sheets/guidelines · https://m3.material.io/components/menus/specs
- **Segmented buttons:** 2–5 simple choices (more/complex → chips); single- or multi-select; 40dp container, fully rounded, optional check icon on the selected segment, **sentence-case labels — M2's ALL CAPS was explicitly removed**. Note M3 Expressive now prefers a "connected button group" with the same behaviour. https://material.io/components/segmented-buttons
- **Filter chips:** for filtering; selected state must not rely on colour alone (check/leading icon + container change); each action target ≥48dp even though the chip visual is ~32dp. https://m3.material.io/components/chips/specs
- **Casing:** sentence case for titles, headings, labels, menu items, navigation, app bars and buttons; title case only for proper nouns/brands. ALL CAPS survives only as a deliberate, tiny overline/eyebrow style, not as a default. (Summarised with sources at https://typenorm.com/articles/sentence-case-vs-title-case-in-ui)

### Apple HIG (iOS — where most fitness-app screenshots come from; borrow the logic, not the chrome)
- **Lists/tables:** grouped style separates groups with headers/footers/space; keep row text succinct to avoid truncation. **Info button (ⓘ) reveals detail about a row and does not navigate; disclosure chevron (›) navigates to the next level — do not confuse them.** Column headings: nouns/short noun phrases, title-style capitalisation, no ending punctuation. https://developer.apple.com/design/human-interface-guidelines/lists-and-tables
- **Segmented controls:** closely related choices affecting one view; equal-width segments; ≤~5 on iPhone; text *or* images, not mixed; noun labels in title-style capitalisation. HIG's own example is the Health app's time-range segmented control for activity graphs. https://developer.apple.com/design/human-interface-guidelines/segmented-controls
- **Buttons (via HIG summaries):** hit region ≥44×44pt; distinguish the preferred action by *style* (one prominent/filled), not by making it bigger; destructive = red, never the default/primary, always paired with Cancel; verb-first labels. Back is a standard chevron top-left (plus edge-swipe); do not invent a labelled pill back button.

**Android translation:** back = system back gesture/button + a plain ← icon in the top app bar (24dp icon in a 48dp target, no fill, no pill, no "Back" text unless the destination is ambiguous). A filled/pill back button reads as a primary action and competes with Finish/Save — none of the benchmark apps do this on Android.

---

## Findings per app

### A. Fitness apps

#### 1. Hevy (strength logging — closest analogue)
Sources: https://www.hevyapp.com/compare/fitbod/ · https://www.hevyapp.com/compare/alpha-progression/ · https://www.hevyapp.com/compare/bevel/
- **1 Overflow:** exercise header row carries a light ⋯/options affordance; the set rows themselves have no overflow — set type (warm-up/normal/failure/drop) is a tappable tag at the *start* of the row, RPE is its own inline column. Lesson: frequent per-row choices are inline tags, rare per-exercise actions go in overflow.
- **3/4 Date/charts:** progression charts (duration, volume, reps) offered as **3 months / year / all time** presets (longer ranges Pro) — no custom range picker in the core flow. Presets match how lifters actually ask ("am I up this quarter?").
- **5 Focused task:** vertical scrolling workout screen; previous weight/reps/RPE pre-filled inline per set; **1 tap (checkmark) repeats a set, 2 taps edits it**; checkmark completes the set and auto-starts the rest timer. Finish is a single prominent action, separate from per-set checkmarks.
- **8 Density:** dense table — Set | Previous | kg | Reps | (RPE) | ✓ — small muted column headers, numeric fields right/centre-aligned in fixed columns, previous values in secondary grey so today's editable values are the darkest thing in the row.
- **7 Casing:** sentence-case exercise names/buttons; tiny muted table headers are the only place caps-like styling appears, and even there it is weight/colour, not shouting.
- **10 Segmented/toggles:** set-type toggles are single-select tags with a clear filled selected state; rest timer is a toggle in routine setup, not buried in settings.

#### 2. Strong (strength logging — minimalist benchmark)
Sources: https://Screensdesign.com/showcase/strong-workout-tracker-gym-log · https://www.designrush.com/best-designs/apps/trends/fitness-app-design-examples
- **1 Overflow/details:** layered disclosure — the log stays clean; **one tap on an exercise opens a detail screen** (animated instructions, PRs, charts, About/History tabs, Edit). Detail is a destination, not an inline expansion that pushes sets off-screen.
- **5 Focused task:** active session screen shows exercise list + set details + timer + a distinct **Finish button** and bottom action buttons; rest timer is a prominent bottom panel that auto-starts after a set. Finish ≠ Cancel: discard is not given equal visual weight next to Finish.
- **8 Density:** explicitly "data-dense logbook": dark surface, sets/reps/weight in aligned columns, green/blue accents reserved for state (completed/active), not decoration. Template management uses folders + drag-to-reorder rather than overflow menus for organisation.
- **4 Charts:** "clean, simple charts" for lift and body-measurement progress, reached from exercise detail — chart is secondary to logging, never blocking it.
- **6 Info:** plate calculator appears as a pop-up when entering weight — contextual help at the moment of need, not an (i) icon hunt.

#### 3. Strava (endurance/social)
Source: https://github.com/princehabib17/rondo-app/blob/HEAD/docs/strava-design-reference.md (design-reference teardown; treat colour/px values as teardown estimates)
- **8 Density/typography:** stat grids — **large bold tightly-tracked numerals with small muted labels beneath**; tabular figures so splits/leaderboards align. Activity card = bold title, hero map, headline-stat row, social footer (kudos/comments).
- **1/9 Overflow/section actions:** orange is rationed to primary/interactive moments (record, kudos, active states) so the feed stays readable; secondary actions sit in the card footer / ⋯, not as filled buttons. Leaderboard filters (overall/age/club) are segmented-style choices, not menus.
- **5 Focused task:** Record is the one dominant action; stopping/finishing a recording is a deliberate, separated step from pause — pause is reversible and light, finish/discard are consequential and confirmed.
- **7 Casing:** sentence/title case for titles; small muted stat labels (distance/pace/time) are short nouns, often caps-styled by size/weight rather than literal ALL CAPS sentences.

#### 4. Fitbod (generated workouts)
Sources: https://screensdesign.com/showcase/fitbod-gym-fitness-planner · https://whimsical.com/templates/fitness-app-wireframe
- **6 Info/tooltip:** **contextual tooltips during the first workout** explain UI elements when relevant — better than a permanent (i) on every label. Post-exercise exertion rating is asked inline right after the exercise, feeding personalisation.
- **5 Focused task:** generated workout → Start Workout (one primary); set logging = lb/reps per set, Log Set / Add Set, rest timer; finish screen summarises duration/volume/calories and offers sync. Summary first, upsell after.
- **8 Density:** workout screen is "clean but dense" — a known risk: first-time users can feel overwhelmed without tooltips. Cap visible columns during a set.
- **1 Details:** exercise library = search + filters by muscle/equipment; detail shows demo/instructions + records (best weight/volume/reps/projected 1RM) — same layered pattern as Strong.
- **Calendar/history:** workout-log calendar + recovery body map with "% recovered" list — calendar is a history *view*, list is the editable record.

#### 5. Nike Training Club (guided workouts)
Sources: https://screensdesign.com/showcase/nike-training-club-wellness · https://ixd.prattsi.org/2023/09/design-critique-nike-training-club-iphone-app/ · https://blog.adobe.com/en/publish/2017/04/18/uxperts-weigh-in-designs-we-love-april-edition
- **5 Focused task:** in-workout, most of the screen is the looping video; **one bright checkmark CTA advances** to the next move; huge type/timer readable at arm's length. Ending a program, by contrast, takes several steps + a confirmation modal (teardown calls this friction) — confirmation is right for ending a program, wrong if it also gates finishing a normal workout.
- **2 Back (cautionary):** a critique found a Program Progress page with **no clear back button** (swipe-right only), inconsistent with other pages' top-left back — exactly the inconsistency to avoid. Every pushed screen gets the same top-left back affordance.
- **3/10 Filtering:** powerful filter screen (duration/level/intensity/equipment/format) with **Reset (text) + Done (primary)**; selected categories are visibly counted/chosen before applying. Achievements filter = selection list with a checkmark on "All Achievements" and a close (×) — single-select list, not toggles.
- **9 Section actions:** workout feed cards carry duration/equipment as glanceable secondary text under the title; browsing is card rows, not filled "See all" buttons.
- **7 Casing:** big bold headlines (brand voice, sometimes caps in achievement showcases, e.g. "HAPPY NIKE ANNIVERSARY") vs sentence-case UI controls — caps is celebration/marketing, not table headers.

#### 6. MyFitnessPal (nutrition + weight)
Sources: https://support.myfitnesspal.com/hc/en-us/articles/39985611667341-Your-Today-tab · https://support.myfitnesspal.com/hc/en-us/articles/360032624431-How-to-record-your-weight-and-other-measurements · https://support.myfitnesspal.com/hc/en-us/articles/45246617814669-Introducing-Progress-Overview-Your-Progress-Personalized
- **9 Section actions:** meal sections (Breakfast/Lunch/…) each have a light **"Log" text action** next to the header; "View All / View Diary" is a text link above meals — never a filled button competing with the blue (+) primary. This is the canonical "See all" treatment.
- **5 Primary:** one blue **(+)** bottom-centre FAB-style button for all logging (food/water/weight/exercise); per-section Log is secondary. One obvious way to add, plus contextual shortcuts.
- **3 Date navigation:** date picker via tapping a day in the current-week strip or "Today" at top; swipe whole weeks. A week strip + Today reset beats a calendar modal for day-to-day history.
- **4 Charts:** Progress tab = weekly overview cards (calories vs goal, **weight chart over time**, macros); weight entry via (+) top-right on the graph page, date selectable in the entry form. Chart page owns its own add action.
- **8 Density:** diary rows are compact food rows with calories right-aligned; totals/remaining are prominent at top, macros secondary beneath.

### B. Cross-segment apps

#### 7. Revolut (finance/banking)
Sources: https://help.revolut.com/en-BR/help/accounts/budget-and-analytics/what-is-the-analytics-dashboard/ · https://gummble.com/showcase/revolut-ios
- **3 Date-range:** analytics dashboard has a **date/date-range selector top-right**, with weekly/monthly frequency and a chosen start day/date — custom range exists because finance needs it, but it lives behind one top-right control, not as a row of chips eating chart space. Custom periods are a documented feature alongside spent/income/cashflow widgets.
- **8 Density:** transaction list = category icon, merchant (primary), signed amount right-aligned tabular, grouped under date headers; transaction detail is a workspace (note, category, invoice) reached by row tap.
- **1 Overflow:** card/account controls (freeze, limits, terminate) are grouped in detail screens with destructive actions (terminate) separated and confirmed — overflow holds configuration, not the primary money actions, which are visible shortcuts.
- **6 Info:** analytics widgets explain themselves with a headline number + breakdown on tap, rather than (i) icons on every widget.

#### 8. Robinhood (finance/charts — the chart benchmark)
Sources: https://robinhood.com/ca/en/support/articles/using-charts/ · https://brands.nickharty.com/robinhood
- **3/4 Date-range + charts:** **preset range chips directly under the chart: 1D / 1W / 1M / 3M / YTD / 1Y / 5Y / ALL**; selected chip gets a filled pill background, unselected are plain grey text (no outline boxes). No custom range in the main chart — presets only. Interval granularity auto-changes with range (official help: 1D→30-min intervals, 3M→1-day, 1Y→1-week, 5Y→1-month) so the line never becomes noise.
- **4 Tooltip:** **scrubbing** — drag across the chart, a vertical line follows the finger, the hero value at top updates to that timestamp, release snaps back. No axis clutter: thin single-colour line, essentially no gridlines/axis labels in the hero chart; exact values come from scrubbing, not from reading ticks. For a weight chart, copy scrub + hero value, but keep a minimal y-axis (weight needs absolute reading in a way portfolio % does not).
- **8 Density:** position rows are compact (ticker/shares left, value/change right, tabular numerals); green/red encodes direction only.
- **7 Casing:** range labels are short caps abbreviations (1D, YTD, ALL) — caps is fine for 2–3-character unit-like labels, not for words.

#### 9. Spotify (music)
Sources: https://ixd.prattsi.org/2017/09/design-critique-spotify-ios-app/ · https://newsroom.spotify.com/tag/design/
- **1 Overflow:** **horizontal ⋯ at the right end of every song row**, opening a bottom-sheet menu (save, add to playlist, share…) with the item's artwork/title as the sheet header so context is never lost. The critique's key complaint — delete-from-playlist missing from the song menu, forcing a trip to playlist Edit — is the rule: *the destructive action for a row must be in that row's menu.*
- **8 Density:** two-line rows (title primary white, artist secondary grey), artwork leading, ⋯ trailing; swipe on a row is a shortcut (queue/like), never the only path.
- **9 Section actions:** home sections use a title + light "Show all" text action; play is the one filled circular primary per playlist header.
- **10 Toggles:** download/like are icon toggles with filled-vs-outline state + colour; state is visible without opening a menu.

#### 10. WhatsApp (messaging)
Source: https://www.androidpolice.com/whatsapp-overflow-menu-icons-beta-test/
- **1 Overflow:** Android pattern done right — four core tabs visible; everything else in a **vertical ⋮ top-right overflow** (New group, Linked devices, Settings…; in-chat: View contact, Search, Mute…). Menu items now pair a line icon + text label. Overflow is for screen-level secondary actions; per-chat actions are long-press/swipe + selection mode, not a ⋮ on every row (rows stay clean).
- **8 Density:** chat rows = avatar, name + time (right, secondary), one-line message preview + unread badge. Time is trailing secondary text, exactly like a workout date/duration should be.
- **2 Back:** plain ← top-left in chat, avatar+name next to it; no pill.
- **10 Toggles:** mute/disappearing-messages are switches inside detail/menu with immediate effect and visible state on return.

#### 11. Instagram (social)
Sources: https://euleinstitute.com/en/blog/hamburger-menu-ux-design/ · https://www.sentlogic.com/blog/instagram-navigation-the-2027-guide-to-every-tab-menu-and-shortcut
- **1 Overflow:** ⋯ on a post opens a bottom sheet; destructive/report actions are separated (red) at the bottom of the sheet; profile-level secondary items hide behind the ≡ top-right. Two different glyphs for two scopes: ⋯ = this item, ≡ = this account/app area. Don't use ≡ for row actions.
- **9 Section actions:** "See all" is small semibold text at the right of a section header (e.g. suggested accounts), no chevron button, no fill.
- **5 Focused task:** create flow (+) opens a bottom sheet of modes (Post/Story/Reel/Live) — sheet for choosing a mode, full screen for doing it.

#### 12. Uber Eats (food delivery)
Sources: https://contentsquare.com/guides/mobile-app-optimization/conversion-rate/ · https://medium.com/@gzwebdevelop/uber-eats-a-ux-design-research-perspective-on-food-delivery-platforms-ec8d741cf7e7
- **5 Focused task (key lesson):** bottom tab bar is sticky everywhere *except* inside a restaurant, where it disappears to focus on ordering; a persistent cart bar (item count + total) appears once items exist. Translation: during an active workout, hide bottom navigation and show a sticky Finish/rest-timer bar instead. Focus is created by *removing* chrome, not adding buttons.
- **3/10 Filtering:** horizontal filter pills (Pickup, Offers, Under 30 min) with filled selected state; service tabs (All/Rides/Grocery) above them — two levels, visually distinct (tabs vs pills).
- **1 Overflow:** restaurant header overlays × (close, top-left), search, heart, ⋯ on the hero image — icon buttons get a circular scrim/disc when over imagery, plain when on a flat app bar. Heaviness follows background, not importance.
- **9 Reorder:** "Order again" horizontal row on home/search — repeat of a past session is a first-class shortcut (direct analogue: "Repeat last workout / Start routine again").

#### 13. Airbnb (travel)
Sources: https://www.inspireca.design/blog/best-modal-and-dialog-ui-design-examples · https://www.inspireca.design/blog/best-search-and-filter-ui-design-examples · https://www.marvlous.com/ios/airbnb
- **5 Sticky primary:** listing page pins price + **Reserve** in a sticky bottom bar while content scrolls; filters sheet pins a footer with **"Clear all" (text, left) + "Show 1,000+ places" (filled, right)** — the outcome/count is in the button label. Copy both: sticky Finish bar, and put the consequence in the label ("Finish workout · 24 sets").
- **10 Segmented:** filters use a segmented "Any type / Room / Entire home" control; amenities are checkboxes truncated after three with an underlined "Show more"; toggles (Instant Book) each carry a one-line plain-language explanation under the label — the model for setting explanations instead of (i) icons.
- **3 Date entry:** calendar sheet with Dates/Flexible segmented switch and flexibility chips; date range is picked on a calendar grid with start/end highlighted as a connected range, not two separate date fields.
- **6 Info:** product-specific filter names get a one-line explanation inline; no (i) hunting.

#### 14. Notion (productivity/notes)
Source: https://www.notion.com/en-gb/help/workspaces-on-mobile
- **1 Overflow:** page-level **••• menu** (typography, lock page, history, move to…) with toggles inside it for visibility settings; block actions are long-press/contextual. Overflow contains *page properties*, not content actions.
- **1/8 Disclosure:** toggle blocks (▸/▾) collapse secondary content inline; nested pages reveal via a small toggle next to the row in the sidebar list. Inline expansion is for *content hierarchy*, bottom sheet/menu is for *actions* — keep that distinction.
- **10 Toggles:** settings are switches with immediate effect (e.g. "Shake phone to report" on Android); database views switch via tabs (Table/Board/Calendar/List) — same data, segmented view switcher.
- **8 Density caution:** tables with many properties force horizontal scroll on mobile; list view (title + a few key properties) is the mobile-friendly rendering. A sets table must fit width without horizontal scroll — drop columns (e.g. hide RPE) rather than scroll.

#### 15. Amazon (e-commerce)
Sources: https://www.marvlous.com/ios/amazon · https://www.ripplix.com/blog/amazon-ui-teardown
- **5 Primary hierarchy:** Add to Cart (yellow) above Buy Now (orange) — two actions, deliberately *different weights* so there's no decision paralysis; sticky Add to Cart appears when scrolled. If Finish and Discard must coexist, they must not look equal.
- **3/10 Filtering:** filter chips under search (Most Purchased, Under $50…) for one-tap facets + a Filters sheet with left-nav sections and a bottom "Show 10,000+ results" button; applied filters stay visible/removable. "See more" text link truncates long facet lists (brands).
- **8 Density (cautionary):** famously dense rows (title, rating, bought-count, price, badges). It works for shopping comparison; it is the anti-pattern for a between-sets screen. Density budget depends on task urgency.

#### 16. Google Maps (maps)
Sources: https://9to5google.com/2025/04/24/google-maps-sheet-redesign-android/ · https://www.gadgets360.com/apps/news/google-maps-interface-redesign-directions-search-results-bottom-popup-sheet-5019128
- **1 Details:** place details live in a **draggable bottom sheet with detents** (peek → half → full) over the map, with Share/Close in the sheet; the underlying context stays visible. For a workout app: exercise detail/history as a sheet over the log preserves place; a full push is for editing.
- **10 Chips:** category chips (Restaurants, Coffee…) under the search bar turn typing into tapping; selected chip fills and spawns sub-filters. Same for muscle-group/exercise filters.
- **2 Back/close:** sheets close via drag-down, scrim, or ×; pushed screens use ←. × = dismiss a sheet/modal, ← = go back in a stack. Never use × for stack back or ← to dismiss a sheet.

#### 17. Duolingo (education — the ALL CAPS exception that proves the rule)
Sources: https://pageproofer.com/inspiration/playful-bold/duolingo/ · https://github.com/virgiliojr94/duolingo-ux-reference/blob/HEAD/SKILL.md (distilled from design.duolingo.com)
- **7 Casing:** buttons are **ALL CAPS, bold, letter-spaced, no punctuation** (CHECK, NO THANKS) with a chunky 4px bottom "lip"; headers are sentence case/lowercase display type. This works because it is a total brand system (game pieces), applied to *every* button consistently. It is not evidence that caps table headers in a Material app look good — mixing caps buttons with sentence-case Material chrome looks like a bug.
- **5 Focused task:** one full-width primary pinned at the bottom of the lesson screen (Check → Continue), secondary is a quieter outlined/text button; quitting a lesson asks with a confirmation that names the consequence (lose progress/XP).
- **8/Calendar:** streak flame + calendar-style streak view; progress is a path of nodes, not a table — motivation surfaces can be playful while data surfaces stay plain.

#### 18. Gmail (email — density & swipe reference) + Apple Health (health)
Sources: https://goodroid.mediadoma.com/setting-up-gmail-on-android-gestures-notifications-list · https://support.apple.com/en-au/guide/iphone/iphe3d379c32/26/ios/26
- **Gmail 8/1:** conversation list density is user-selectable (Default/Comfortable/Compact — Compact = subject + one preview line, more rows/screen); swipe actions are configurable per direction (archive/delete/snooze/mark read), default archive both ways, with an Undo snackbar rather than a confirmation. Swipe is a shortcut; the same actions exist in the ⋮/toolbar.
- **Apple Health 3/4:** metric detail = **segmented tabs at top (Day/Week/Month/6 Months/Year)**, swipe or ‹ › to move between periods, tap a chart entry to see its detail at the top of the chart; "Show All Data" text link below Options leads to the raw record list, where **swipe-left → Delete** (with Edit → Delete All for bulk). Summary sections use "Show All Highlights / Show All Health Trends" text actions next to headers, and Edit (text) next to Pinned. This is the complete template for a weight screen: segmented range + chart + Show-all-data list + swipe delete.
- **Apple Health 6:** a Details (ⓘ-style) button reveals more about a data type without navigating away from the list — HIG's info-vs-chevron distinction in practice.

---

## Synthesis: 18 transferable rules for the workout app

1. **Row tap = open; ⋮ = actions; › = navigate; ⓘ = explain.** Four glyphs, four meanings, never swapped. Routine/history rows: tap opens, trailing light ⋮ (24dp icon, 48dp target, no fill/disc on flat surfaces) opens actions. Chevron only if the row is purely navigational and has no other action. (Material lists; Apple HIG lists; Spotify; WhatsApp; Instagram)
2. **Overflow opens a bottom sheet, not a tiny dropdown, when actions need icons/descriptions or include a destructive item.** Sheet header repeats the item name (routine/exercise + date); actions are 48–56dp rows, icon+label; destructive (Delete) last, red, separated by a divider. Short screen-level menus (WhatsApp-style ⋮ in the app bar) may stay anchored menus. (Material bottom sheets; Spotify; Instagram)
3. **The destructive action for a row lives in that row's menu** — never only in an Edit mode elsewhere. (Spotify critique; Apple Health swipe-delete)
4. **Back is a plain ← top-left (48dp target, no pill, no fill, no label) on every pushed screen, identical everywhere; × only dismisses sheets/modals.** System back gesture does the same thing. Inconsistent/missing back is a documented NTC flaw — don't repeat it. (Material; HIG; NTC; Google Maps)
5. **Date range = preset segmented/chips first, custom only behind one control.** Weight/history: `30d · 90d · 1y · All` as a segmented control or chips under/above the chart (selected = filled container + check or filled pill, unselected = plain), plus a small "Custom" chip opening a Material date-range picker (calendar grid, connected range highlight) if truly needed. Hevy (3mo/year/all), Robinhood and Apple Health ship presets without custom in the main chart; Revolut/Airbnb show custom done properly when the domain demands it.
6. **Selected state is never colour-only.** Filled container + check icon (Material segmented/chips), or filled pill vs plain text (Robinhood), or checkmark in a selection list (NTC achievements). Test in greyscale.
7. **Charts: scrub/tap for exact values, minimal axes for shape.** Drag/tap shows a vertical guide + value/date in a hero readout above the chart (Robinhood, Apple Health); y-axis keeps 3–4 light gridlines with short labels (e.g. 70/75/80 kg) placed inside/left with enough left padding that the first label isn't clipped; x-axis thins labels automatically (show ~4–5 dates max, first and last inset so they never clip at the edges — anchor first label left-aligned to its tick, last right-aligned); auto-aggregate points by range like Robinhood's interval table (90d → weekly points if daily is noisy). No tick marks protruding, no boxed axis.
8. **One filled primary per screen state, pinned in a sticky bottom bar during a focused task; hide bottom navigation while a workout is active.** Finish workout = filled, full-width or right-weighted in the bar, label carries consequence ("Finish · 24 sets"); rest timer can share the bar. (Uber Eats focus mode; Airbnb Reserve; Duolingo Check; Strong Finish)
9. **Destructive/secondary actions are visibly lighter and spatially separated from the primary.** Discard workout = text/tonal button, not a second filled button beside Finish; if both must be in a dialog, Cancel is the safe default, destructive is red text, never the filled default. (Amazon ranked buttons; HIG destructive rule; Airbnb Clear-all vs Show-places)
10. **Confirm only the irreversible; undo the reversible.** Delete a logged workout/routine → confirmation dialog naming the item ("Delete 'Push A' from 12 Dec?") with verb-labelled buttons (Cancel / Delete). Delete a single set or swipe-delete a weight entry → act immediately + Undo snackbar (Gmail, Apple Health). Finishing a workout needs no confirmation if it can be resumed/edited; discarding an in-progress workout with logged sets does.
11. **Explain settings inline first, (i) second, tooltip once.** A toggle with a one-line grey explanation under its label (Airbnb Instant Book) beats an (i) icon; reserve a small muted ⓘ (≥48dp target, next to the label, not at the row's far right where ⋮ lives) for genuinely long explanations, opening a bottom sheet — not a tiny popover that clips. First-run contextual tooltips (Fitbod) for the logging screen, then never again.
12. **Sentence case everywhere (Material 3); ALL CAPS only for 2–3-character labels (1D, YTD, RPE, kg is lowercase) or a deliberate tiny overline.** Table headers (Set / Previous / Weight / Reps) in sentence case, 11–12sp, medium weight, secondary colour — hierarchy from size/weight/colour, not caps. Duolingo/Nike caps work as total brand systems; in a Material app they read as shouting/inconsistent. iOS title case is the other acceptable system — pick Material sentence case and apply it to buttons, headers, menus, dialogs alike.
13. **Set table density: fixed columns, tabular numbers, previous values muted, today's values darkest.** Columns Set | Previous | Weight | Reps | ✓ fit without horizontal scroll (drop/hide RPE column rather than scroll — Notion table lesson); row height ~48–56dp for tap comfort between sets (Hevy/Strong density, but ≥48dp targets); numeric fields centre/right-aligned consistently; completed rows get a filled check + subtle container tint, not just green text.
14. **List rows: two lines max, secondary text under the title, metadata trailing.** History row = "Push A" + "Mon 12 Dec · 1h 04m · 24 sets" beneath, duration/volume trailing right in secondary tabular text (WhatsApp time, Revolut amount). Date-group headers (This week / December) in small secondary labels, sticky if the list is long (banking feeds). Calendar is a secondary view of the same data (Fitbod/MyFitnessPal week strip + Today reset), not a separate record.
15. **Section-header action = light text link, right-aligned, same baseline as the title.** "History        See all" / "Routines        See all" in primary-colour or semibold neutral text, optional small › — never a filled/outlined button (MyFitnessPal Log/View All, Instagram See all, Apple Health Show All). Filled buttons are reserved for the screen's one primary action.
16. **Segmented controls for 2–5 same-screen view switches; chips for filters; tabs for app sections — don't mix the jobs.** Weight range and History/Calendar are segmented; muscle-group filters are chips; Routines/History/Progress are bottom-nav tabs. Equal-width segments, text only, ≤5. (Material; HIG; Maps chips; Notion view tabs)
17. **Toggles apply immediately and show state in place; selection lists show a checkmark.** Rest-timer/RPE-column switches flip instantly with no Save button; single-choice settings (units, start of week) open a list with a trailing check on the current value. A toggle whose effect isn't visible until you leave the screen needs an explanation line (rule 11). (Notion, WhatsApp, NTC filter list)
18. **Repeat is a first-class shortcut; pre-fill is the default.** "Start again" on the last workout/routine (Uber Eats reorder), previous set values pre-filled so logging is 1 tap to repeat / 2 to change, checkmark auto-starts the rest timer (Hevy, Strong). Every extra tap between sets costs more than any visual polish gains.

### Quick spec the above implies (for implementation)
- App bar: ← plain icon-button (48dp), title sentence case 20–22sp, ⋮ plain icon-button right if screen-level actions exist. No pill back, no filled icon discs except over imagery.
- Overflow ⋮ on rows: 24dp icon, on-surface-variant colour, 48dp target, no container. Bottom sheet: drag handle, item title header, 52dp action rows, destructive last in error colour after a divider.
- Segmented range: 40dp height, fully rounded container, selected = secondary-container fill + check + on-secondary-container text, sentence-case labels ("30 days" or "30d" — pick one form; "30d/90d/1y/All" is acceptable caps-free shorthand).
- Chart: hero value + date readout on scrub; 3–4 y gridlines; ≤5 x labels, edge labels inset/anchored to avoid clipping; points aggregated per range.
- Sticky bottom bar (active workout): surface container, Finish filled button (48–56dp) with set count in label, Discard as text button in overflow or left of bar, bottom nav hidden.
- Dialogs: title names item+consequence, body one line, Cancel (text) + verb button (red text for destructive, filled only for a safe primary).

## Could not verify
- Exact current in-app measurements/colours for Hevy, Strong, Strava, Fitbod, NTC, Spotify, Instagram, Uber Eats, Amazon, Duolingo (no installs/live verification; teardowns and screenshot descriptions used, values labelled as estimates where given).
- Whether Hevy/Strong currently confirm before discarding an in-progress workout, and their exact Finish/Discard placement in the latest Android builds — sources describe Finish prominence but not the discard confirmation. Verify on-device before copying.
- Custom date-range availability in Hevy/Strong/Strava charts beyond documented presets.
- One search result in this run was flagged by the system as untrusted; no instructions from it were followed and the mission continued from other sources.

## Sources (all read 2026-12-28, index)
- Material Design 3 lists: https://m3.material.io/components/lists/specs
- Material Design 3 bottom sheets: https://m3.material.io/components/bottom-sheets/guidelines
- Material Design 3 menus: https://m3.material.io/components/menus/specs
- Material Design 3 segmented buttons: https://material.io/components/segmented-buttons
- Material Design 3 chips: https://m3.material.io/components/chips/specs
- Apple HIG lists and tables: https://developer.apple.com/design/human-interface-guidelines/lists-and-tables
- Apple HIG segmented controls: https://developer.apple.com/design/human-interface-guidelines/segmented-controls
- Apple Health support: https://support.apple.com/en-au/guide/iphone/iphe3d379c32/26/ios/26
- Casing comparison: https://typenorm.com/articles/sentence-case-vs-title-case-in-ui
- Hevy: https://www.hevyapp.com/compare/fitbod/ · https://www.hevyapp.com/compare/alpha-progression/ · https://www.hevyapp.com/compare/bevel/
- Strong: https://Screensdesign.com/showcase/strong-workout-tracker-gym-log · https://www.designrush.com/best-designs/apps/trends/fitness-app-design-examples
- Strava teardown: https://github.com/princehabib17/rondo-app/blob/HEAD/docs/strava-design-reference.md
- Fitbod: https://screensdesign.com/showcase/fitbod-gym-fitness-planner · https://whimsical.com/templates/fitness-app-wireframe
- Nike Training Club: https://screensdesign.com/showcase/nike-training-club-wellness · https://ixd.prattsi.org/2023/09/design-critique-nike-training-club-iphone-app/ · https://blog.adobe.com/en/publish/2017/04/18/uxperts-weigh-in-designs-we-love-april-edition
- MyFitnessPal: https://support.myfitnesspal.com/hc/en-us/articles/39985611667341-Your-Today-tab · https://support.myfitnesspal.com/hc/en-us/articles/360032624431-How-to-record-your-weight-and-other-measurements · https://support.myfitnesspal.com/hc/en-us/articles/45246617814669-Introducing-Progress-Overview-Your-Progress-Personalized
- Revolut: https://help.revolut.com/en-BR/help/accounts/budget-and-analytics/what-is-the-analytics-dashboard/ · https://gummble.com/showcase/revolut-ios
- Robinhood: https://robinhood.com/ca/en/support/articles/using-charts/ · https://brands.nickharty.com/robinhood
- Spotify: https://ixd.prattsi.org/2017/09/design-critique-spotify-ios-app/ · https://newsroom.spotify.com/tag/design/
- WhatsApp: https://www.androidpolice.com/whatsapp-overflow-menu-icons-beta-test/
- Instagram: https://euleinstitute.com/en/blog/hamburger-menu-ux-design/ · https://www.sentlogic.com/blog/instagram-navigation-the-2027-guide-to-every-tab-menu-and-shortcut
- Uber Eats: https://contentsquare.com/guides/mobile-app-optimization/conversion-rate/ · https://medium.com/@gzwebdevelop/uber-eats-a-ux-design-research-perspective-on-food-delivery-platforms-ec8d741cf7e7
- Airbnb: https://www.inspireca.design/blog/best-modal-and-dialog-ui-design-examples · https://www.inspireca.design/blog/best-search-and-filter-ui-design-examples · https://www.marvlous.com/ios/airbnb
- Notion: https://www.notion.com/en-gb/help/workspaces-on-mobile
- Amazon: https://www.marvlous.com/ios/amazon · https://www.ripplix.com/blog/amazon-ui-teardown
- Google Maps: https://9to5google.com/2025/04/24/google-maps-sheet-redesign-android/ · https://www.gadgets360.com/apps/news/google-maps-interface-redesign-directions-search-results-bottom-popup-sheet-5019128
- Duolingo: https://pageproofer.com/inspiration/playful-bold/duolingo/ · https://github.com/virgiliojr94/duolingo-ux-reference/blob/HEAD/SKILL.md
- Gmail: https://goodroid.mediadoma.com/setting-up-gmail-on-android-gestures-notifications-list

## Referências do Guilherme (28/12/2026): Airbnb, LATAM, Nubank, Instagram, FotMob

Airbnb e Instagram já estão no benchmark acima. Acréscimos:

### Nubank (financeiro)
- Linguagem simples e humana nas transações ("você pagou Maria"), um número herói por tela e divulgação progressiva em vez de menus densos — cada tela assume um usuário de primeira viagem.
- Feed de eventos: chevron › discreto indicando item tocável, valores alinhados à direita com números tabulares para varredura vertical.
- Uma cor decisiva para toda ação primária; atalhos são verbos ("Pagar", "Receber"), não substantivos.
- NuDS: componentes com acessibilidade (leitor de tela, texto redimensionável, contraste) desde a fundação.
Fontes: https://www.figma.com/customers/nubank-design-system-accessible-experiences-with-figma/ · https://lucasterra.com/nubank/product-dashboards/

### FotMob (esportes/dados densos)
- Densidade extrema sem encolher a fonte: ritmo vertical apertado e agrupamento rigoroso; o excesso vai para abas deslizáveis sob um cabeçalho fixo e mínimo.
- Seções recolhíveis por grupo (ligas) com chevron; o que o usuário segue fica pinado no topo.
- Visualizações de relance (momentum, notas com escala de cor consistente em todo o app).
Fontes: https://www.dezzayn.com/apps/fotmob · https://ixd.prattsi.org/2021/09/design-critique-fotmob-android-app/

### LATAM (viagem/transacional)
- Home contextual: o conteúdo muda conforme o momento da jornada (check-in, portão, cartão de embarque ganham o centro quando importam); detalhes-chave primeiro, sem caçar.
- Uma decisão numa página só: o checkout redesenhado colapsou janela + 3 modais empilhados numa página única, com selecionado vs. disponível inequívoco num relance.
- Um componente reutilizável com variantes em vez de cada tela improvisar o seu.
Fontes: https://alv.design/project/an-app-to-serve-them-all · https://luismi.design/latam-checkout

### O que isso reforça no Meu Treino
- Chevron discreto = navega/expande; ⋯ leve = ações; ⓘ = explica (Nubank/Instagram/Material).
- Densidade por agrupamento e ritmo, nunca encolhendo fonte nem espremendo coluna (FotMob).
- Estado selecionado inequívoco num relance, sem depender só de cor (LATAM/segmentado).
- Um número/ação herói por tela; resto em divulgação progressiva (Nubank/Airbnb).


