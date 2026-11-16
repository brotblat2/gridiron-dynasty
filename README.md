# Gridiron Dynasty

A browser-based 11-on-11 football game and a multi-season franchise simulator. It uses WebGL when available and a Canvas fallback with the same field coordinates and camera.

## Run locally

From this directory, run `npm run dev` and open [localhost:8000](http://localhost:8000). Run `npm test` for the gameplay, franchise, and schedule checks. The preview builds the site automatically and requires no external packages.

## On the field

- **Keyboard** — WASD or arrows move and Shift sprints. Use 1–5 to call a play or target a receiver. Q selects a bullet, T a touch pass, and E a lob. Space snaps, tackles, attempts a catch, or continues depending on the play. F switches players, R goes for the ball, and G sheds a block. J jukes, X spins, C trucks, B stiff-arms, V dives, and Z slides with a scrambling quarterback. A / D aims kicks, 0 centers aim, and K or Space sets power and accuracy. P changes cameras, M flips the play, Backspace opens audibles, and Esc pauses.
- **Touch** — Drag the analog stick and use the actions for the current play. Tap a receiver to throw the selected pass type, swipe up for a lob, or swipe down for a bullet. Settings can swap sides and enable sprint at the edge of the stick.
- **Standard gamepad** — Left stick moves, A triggers the main action, and RB sprints. B spins, LB + B jukes, Y trucks on offense or goes for the ball on defense, X switches players, and LB sheds blocks. D-pad left/right selects a receiver, A or D-pad up throws a touch pass, LT throws a bullet, and RT throws a lob.

Practice offers offense, defense, kickoff returns, and repeated 45-yard field goals. Browse the playbook by formation or start with situational suggestions. Before the snap, use **Audible** to switch plays within the same formation or **Hot routes** to change one receiver's assignment. Quick Play compares each club's overall, offense, defense, and five highest-rated players before kickoff. Key Moments in Franchise starts with a fourth-quarter drive.

## Franchise

Open **Franchise** to continue a save, run an existing club, or start an international expansion team. International Expansion grows to 36 teams in Season 1 and 40 in Season 3. Each conference starts with two International clubs and adds two more in the second wave. Your selected city and its archrival meet twice per season, once at each venue. Standard Franchise uses the 32-team league. Each format runs 17 games per team over 18 weeks and qualifies 14 teams for the playoffs.

| Club | Stadium | Default turf |
| --- | --- | --- |
| Madrid Toros | Castellana Stadium | Green |
| London Sentinels | Thames Stadium | Royal blue |
| Jerusalem Lions | Judea Stadium | Green |
| Paris Royals | Seine Stadium | Green |
| Beijing Dragons | Imperial Stadium | Crimson |
| Tokyo Thunder | Tokyo Bay Stadium | Violet |
| Lagos Breakers | Lagos Lagoon Stadium | Deep teal |
| Accra Goldwings | Golden Coast Stadium | Charcoal |

New expansion franchises start with roster review and editable protection lists. Existing clubs protect up to 42 players while exposing at least 10 eligible veterans when available. Each newcomer can draft 28 veterans, and an existing club can lose at most five players. Scout and watch prospects on the rookie big board throughout expansion. The same class then goes through the seven-round rookie draft. In Season 3, manage your protection list while the four newest clubs draft veterans.

Use **Stadium** to change a venue's name, turf, or roof and see the changes in a live preview. The home venue determines the stadium for each game.

Use **Roster** to search the active roster, set each player's depth slot, or manage the practice squad. Free-agent signings open the updated roster at the new player's position. In **Trades**, filter the trade finder by position, minimum overall, minimum contract years, and maximum age. Open a club's asking price in the trade editor to adjust the package and see the cap impact.

The offseason starts with expiring contracts. Advance through three rounds of free agency while scouting the rookie class, then make your picks in the seven-round draft. Review, accept, decline, or counter incoming offers in **Trades → Inbox**.

### Starting rosters

Tap **Import current NFL roster** under **Starting roster** on the main menu. The browser saves one roster for Quick Play, Practice, and new standard and expansion franchises. The game loads the latest published active roster from [nflverse](https://github.com/nflverse/nflverse-data), with ratings based on the current and previous two regular seasons. Players with insufficient matching statistics start at 68 OVR. NFL players join the corresponding fictional clubs. An expansion franchise with all 32 clubs represented uses imported players for its first veteran expansion draft.

For a custom historical roster, choose **Import a stats file** from the main menu's starting roster controls. Import one or more CSVs or JSON arrays with a stable player ID, name, position, season, and stat columns. The importer accepts [nflverse regular-season player totals](https://nflreadr.nflverse.com/reference/load_player_stats.html). A minimal CSV example uses `player_id,player_display_name,position,season,attempts,passing_yards,passing_tds,passing_interceptions`.

The default window is the three seasons ending with the latest season in the files. Overall ratings compare players at the same position using position-specific production and efficiency, recency weighting, and a small-sample adjustment. Defensive ratings are based on recorded events and approximate impact. Offensive line positions and any other positions without matching supported data retain fictional players. Imported players are distributed across fictional teams by position. The files are processed in the browser and the resulting roster is saved with the franchise.

Imported offensive linemen get estimated overalls from [PFR regular-season snap counts](https://nflreadr.nflverse.com/reference/load_snap_counts.html) and [career and draft data](https://nflreadr.nflverse.com/reference/load_draft_picks.html) via nflverse. The estimate weights recent playing time, offensive snap share, and available career value and honors. Draft position contributes most when there is little NFL playing time. A player with no usable evidence retains the default rating. **Continue** updates older imported linemen in place. It reorders the original offensive-line depth chart only if the franchise is still at its start and the chart has not been manually changed.

The franchise cap is $301.2M. Veteran contract estimates use a position-specific market curve. Free-agent asks reflect rating and age, and drafted rookies sign on a separate scale. Older saves reprice generated starting contracts and unsigned free agents when loaded. Trades account for position, age, upside, contract surplus, and pick timing. Clubs demand a first-round pick or a comparable player for young stars.

Franchise progress saves in the current browser. Use **Save data** to export or import a JSON backup.
