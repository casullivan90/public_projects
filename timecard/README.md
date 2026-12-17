# Time card

A time card for Pageland Family Pharmacy. No login and no server. Whatever you type stays in this browser’s localStorage. Nothing is sent anywhere.

The page you open on GitHub Pages is `index.html`, a single file built from this folder. `app.html` is the source page used while developing.

## Use it

[Open the time card](https://casullivan90.github.io/public_projects/timecard/).

1. Type the employee name. It starts blank. The manager name starts as Karla. Change it if needed. A name you have used on this browser can be tapped again.
2. The card is Monday through Saturday, two weeks, always starting on a Monday. A new card opens on the current pay period. Those periods start every other Monday, beginning December 14, 2026. Previous Pay Period and Next Pay Period move a whole pay period, 14 days. Current Pay Period jumps back to that Monday. You can still pick a date. A card already saved on this browser keeps its week.
3. For each day, pick a start and an end. Vacation and Holiday are optional. Notes are optional.
4. Press Print Time Card. In the print window, choose Save as PDF if you want a file.

Start new card asks before it erases anything. That clears the employee and the hours, and the manager name goes back to Karla. Names you typed before stay on this device only.

## Hours

Times run from 7:00 AM to 8:00 PM in 15-minute steps.

On a worked day, a shift scheduled from 9:00 starts at 8:45 so there are 15 minutes to open. Vacation and Holiday stay at 9:00. Turning Vacation or Holiday on moves an 8:45 start to 9:00. Turning it off moves a 9:00 start back to 8:45.

If a shift covers the whole lunch (1:30 to 2:00), 30 minutes comes out. The printed card shows the morning ending at 1:30 and the afternoon starting at 2:00.

Vacation prints in red. Holiday prints **Holiday Pay**. A day with no hours prints as a dash.

If the two-week total is over 80 hours, a warning shows on the screen. It is not printed. The card can still be printed.

## Work on it

```bash
npm install
npm test
npm run dev
```

The dev server opens `app.html`.

Rebuild the page that GitHub Pages serves:

```bash
npm run build:single
```

That refreshes `index.html`. Commit that file with the source. Do not commit `node_modules`, `dist`, or `dist-single`.
