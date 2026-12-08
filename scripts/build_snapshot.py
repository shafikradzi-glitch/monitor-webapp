"""Build data/snapshot.json, the copy of the CBS Command Centre sheet that ships with the app.

The app reads the same shape the Google Sheets API returns ({"values": [[header...], [row...]]})
for each tab, so the live sheet and this snapshot go through one loader.

Customer names are left out on purpose: the site is served on a public URL, so the
Customers tab and the Customer column are only shown when the app reads the live sheet.

Run:  python3 -I scripts/build_snapshot.py   (from the repository root)
"""
import json
import os
from datetime import date

AS_OF = "2026-12-08"
YEAR = 2026
MON = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}
FAM = {"N": "Name items", "P": "Phone chains & loops", "K": "Key chains, figurines & charms",
       "H": "Hair accessories", "O": "Other", "M": "Minyak angin (own line)"}
PAY = {"Q": "QR", "C": "Cash", "T": "TnG", "X": "Not recorded"}
CH = {"w": "Walk-in", "e": "Event", "p": "Phone order"}


def sheet_date(d):
    day, mon = d.split()
    dt = date(YEAR, MON[mon], int(day))
    return f"{dt.strftime('%a')} {dt.day} {mon} {YEAR}"


# weekend | day | time | item | family | pieces | paid | payment | channel | sale no. | notes
SALES = """
W1|16 Oct|6:54 pm|Hand-painted phone chain|P|1|10|Q|w||
W1|16 Oct|7:15 pm|Hand-painted phone chain|P|2|18|Q|w||
W1|16 Oct|9:41 pm|Custom-made name chain|N|1|20|Q|w||
W1|16 Oct|9:43 pm|Custom name charm cube|N|8|40|Q|w||
W1|16 Oct|9:49 pm|Custom name charm cube|N|2|10|Q|w||
W1|16 Oct|9:53 pm|Hand-painted phone chain|P|2|18|Q|w||
W1|16 Oct|11:17 pm|Hair accessories|H|2|10|Q|w||
W1|16 Oct|11:26 pm|Custom name charm, small cube|N|1|13|Q|w||
W1|16 Oct|11:26 pm|Phone chain|P|3|27|Q|w||
W1|16 Oct|11:38 pm|Mini figurine|K|2|10|C|w||
W1|17 Oct|9:15 pm|Single alphabet DIY charm|N|2|14|C|w||
W1|17 Oct|9:26 pm|Fresh-care bubble key chain|K|1|8|C|w||
W1|17 Oct|9:26 pm|Key chain charm|K|1|2|C|w||
W1|17 Oct||Custom name phone chain × 10 (RM20 each) + add-on item (RM5)|P|11|205|X|p||Ordered by phone after meeting at the stall
W1|18 Oct|6:10 pm|Hand-painted phone chain (+ blue)|P|2|18|C|w||
W1|18 Oct|7:00 pm|Cube name charm|N|1|6|C|w||
W1|18 Oct|7:06 pm|Beaded painted phone chain|P|1|13|Q|w||
W1|18 Oct|9:00 pm|Handmade name chain|N|1|40|Q|w||
W1|18 Oct|9:18 pm|Fresh-care bubble key chain|K|1|20|C|w||
W1|18 Oct|9:20 pm|Assorted key chains (RM4 each, 3 for RM10)|K|3|10|C|w||
W1|18 Oct|9:24 pm|Initial name charm|N|1|10|C|w||
W1|18 Oct|9:38 pm|Hair accessory|H|1|6|C|w||
W1|18 Oct|9:53 pm|Hand-painted beads phone chain|P|1|10|C|w||
W1|18 Oct|9:54 pm|Phone attachment|K|1|1|C|w||
W1|18 Oct|10:27 pm|Initial name charm|N|1|11|C|w||
W1|18 Oct|10:33 pm|Beaded phone chain|P|1|10|Q|w||
W1|18 Oct|10:45 pm|Initial name charm|N|1|6|Q|w||
W1|18 Oct|11:26 pm|Name charm|N|1|15|Q|w||
W1|18 Oct|11:30 pm|Name charm|N|1|15|Q|w||Time confirmed after the event
W1|18 Oct|11:45 pm|Name charm + cube|N|1|20|C|w||Time confirmed after the event
W1|18 Oct|11:45 pm|Custom name item|N|1|35|Q|w|U17|Time confirmed after the event
W1|18 Oct|11:45 pm|Hand-painted phone chain|P|1|18|Q|w|U17|Time confirmed after the event
W2|23 Oct|6:35 pm|Custom name charm|N|1|15|C|w||
W2|23 Oct|6:40 pm|Custom name charm|N|1|23|Q|w||
W2|23 Oct|7:02 pm|Custom name charm|N|1|20|Q|w||
W2|23 Oct|7:26 pm|Custom loop|P|1|12|Q|w||
W2|23 Oct|8:00 pm|Handphone small key chains (3 × RM4)|K|3|10|Q|w||
W2|23 Oct|9:21 pm|Custom name item|N|1|25|Q|w||
W2|23 Oct|9:22 pm|Small key chain|K|1|6|Q|w||
W2|23 Oct|9:50 pm|Custom order|N|1|30|Q|w||
W2|23 Oct|9:50 pm|Lace name chain|N|1|30|Q|w||
W2|23 Oct|10:19 pm|Small key chains (3 × RM4 + RM2)|K|4|12|Q|w||
W2|23 Oct|10:26 pm|Hair accessories|H|2|10|Q|w||
W2|23 Oct|11:09 pm|Minyak angin|M|1|28|Q|w||Resale item, not handmade
W2|23 Oct|11:41 pm|Custom name item|N|1|15|C|w||
W2|23 Oct|11:42 pm|Single alphabet key chain|N|1|10|T|w||
W2|24 Oct|7:21 pm|Hair accessories (RM6 × 2)|H|2|10|Q|w||
W2|24 Oct|8:58 pm|Custom name charm (RM17 × 2)|N|2|34|Q|w||
W2|24 Oct|9:13 pm|Custom name charm (RM6 + RM16)|N|2|22|Q|w||
W2|24 Oct|10:13 pm|Custom name charm|N|1|15|Q|w||
W2|24 Oct|10:25 pm|Resin pendant|K|1|2|C|w||
W2|24 Oct|10:42 pm|Beaded phone chain (RM10 × 2 = RM18)|P|2|18|Q|w||
W2|24 Oct|10:54 pm|Loopie key chain + hand-painted phone chain|P|2|20|Q|w||
W2|24 Oct|11:33 pm|Name charm|N|1|15|Q|w||
W2|25 Oct|6:58 pm|Handphone charm|K|1|4|C|w||
W2|25 Oct|7:18 pm|Handmade custom name|N|1|10|Q|w||
W2|25 Oct|7:30 pm|Custom name charm|N|1|15|Q|w||
W2|25 Oct|7:43 pm|Custom name charm|N|1|19|Q|w||
W2|25 Oct|9:33 pm|Handmade phone chains (2 pairs × RM18)|P|4|36|Q|w||
W2|25 Oct|9:36 pm|Handmade phone chains (3 pairs × RM18)|P|6|54|Q|w|U6|
W2|25 Oct|9:36 pm|Custom name (RM15 × 2)|N|2|30|Q|w|U6|
W2|25 Oct|10:02 pm|Custom name|N|1|17|Q|w||
W2|25 Oct|10:41 pm|Small figure key chains (RM6 × 2 = RM10)|K|2|10|Q|w||
W2|25 Oct|10:48 pm|Beaded phone chain|P|1|10|C|w||
W2|25 Oct|10:58 pm|Custom items for two customers (RM35 × 2)|N|2|70|Q|w||
W2|25 Oct|11:03 pm|Beaded phone chain (RM10 × 2 = RM18)|P|2|18|Q|w||
W2|25 Oct|11:34 pm|Loopie phone chain|P|1|10|Q|w||
W3|30 Oct|6:50 pm|Loop key chains (RM12 × 2) + custom name charm (RM20)|N|3|40|Q|w||Listed at RM44, RM40 collected
W3|30 Oct|9:20 pm|Custom name item|N|1|35|C|w||
W3|30 Oct|9:26 pm|Hand-painted phone chain|P|1|10|Q|w||
W3|30 Oct|9:56 pm|Key chain|K|1|6|C|w||
W3|30 Oct|9:58 pm|Cube alphabet key chains (3 pcs, cash part)|N|3|10|C|w|F5|RM16 split: RM10 cash + RM6 QR
W3|30 Oct|9:58 pm|Cube alphabet key chains (QR part)|N|0|6|Q|w|F5|RM16 split: RM10 cash + RM6 QR
W3|30 Oct|10:05 pm|Small cube phone chain|P|1|10|Q|w||
W3|30 Oct|10:13 pm|Hand-painted + beaded phone chain (1 for RM10, 2 for RM18)|P|2|18|Q|w||
W3|30 Oct|10:50 pm|Custom name charm|N|1|20|C|w||
W3|31 Oct|9:28 pm|Small doll key chains × 2 + hand-painted phone chain|K|3|20|Q|w||
W3|31 Oct|9:35 pm|Name charm|N|1|15|Q|w||
W3|31 Oct|10:14 pm|Printed key chain|K|1|4|C|w||
W3|31 Oct|10:19 pm|Beaded phone chain (RM18 a pair × 2)|P|4|36|Q|w||
W3|31 Oct|10:59 pm|Hair accessories|H|2|10|Q|w||
W3|31 Oct|11:32 pm|Name charm|N|1|17|C|w|S6|
W3|31 Oct|11:32 pm|Resin key chains (3 for RM6)|K|3|6|C|w|S6|
W3|31 Oct|11:38 pm|Resin key chains|K|2|4|C|w||
W3|31 Oct|11:56 pm|Custom name charm|N|1|15|Q|w||
W3|1 Nov|6:02 pm|Resin key chain|K|1|2|C|w||
W3|1 Nov|6:15 pm|Figure key chain|K|1|6|C|w||
W3|1 Nov|6:23 pm|Hand-painted phone chain|P|1|10|C|w||
W3|1 Nov|7:03 pm|Custom name charm|N|1|15|Q|w||
W3|1 Nov|7:56 pm|Hand-painted phone chain|P|2|18|Q|w||
W3|1 Nov|8:53 pm|Hand-painted name chain|N|1|10|Q|w||
W3|1 Nov|8:56 pm|Custom name charm|N|1|15|Q|w||
W3|1 Nov|10:22 pm|Key chain|K|1|2|C|w||
W4|6 Nov|8:39 pm|Beaded phone chain|P|1|10|Q|w||
W4|6 Nov|8:53 pm|Hand-painted bead phone chain|P|1|10|C|w||
W4|6 Nov|9:13 pm|Custom name charm|N|1|15|Q|w||
W4|6 Nov|9:35 pm|Custom name charm|N|1|20|Q|w||
W4|6 Nov|9:52 pm|Beaded phone chain|P|1|10|Q|w||
W4|6 Nov|10:11 pm|Custom name charm|N|1|24|C|w||Notebook: C.N.C
W4|6 Nov|11:20 pm|Custom name charm|N|1|22|Q|w||Notebook: C.N.C
W4|7 Nov|7:15 pm|Name charm (RM15 × 2)|N|2|30|Q|w||
W4|7 Nov|7:30 pm|Phone chain (RM10 each, 2 for RM18)|P|2|18|Q|w||
W4|7 Nov|7:57 pm|Name charm|N|1|24|Q|w||
W4|7 Nov|8:30 pm|Key chain|K|1|2|C|w||
W4|7 Nov|8:33 pm|Name charm|N|1|15|Q|w||
W4|7 Nov|8:42 pm|Name loop|N|1|12|Q|w||
W4|7 Nov|9:10 pm|Kids bracelet|O|1|4|Q|w||
W4|7 Nov|9:10 pm|Key chain ("Yuyee")|K|1|18|Q|w||Notebook spelling unclear
W4|7 Nov|9:15 pm|Kids bracelet|O|1|6|Q|w||Second word in notebook unclear
W4|7 Nov|9:24 pm|Hand-painted phone chain|P|1|10|Q|w||
W4|7 Nov|9:50 pm|Beaded phone chains × 2 + custom name charm|P|3|28|Q|w||
W4|7 Nov|9:54 pm|Custom name charm|N|1|15|C|w||
W4|7 Nov|11:23 pm|Mini figurine key chain|K|1|12|C|w||
W5|13 Nov|6:35 pm|Custom name charm|N|1|24|Q|w||Notebook: C.N.C
W5|13 Nov|6:45 pm|Custom name charm|N|1|16|Q|w||
W5|13 Nov|6:50 pm|Beaded phone chain|P|1|10|C|w||
W5|13 Nov|8:01 pm|Custom name charm|N|1|20|Q|w||
W5|13 Nov|8:13 pm|Custom name charm|N|1|15|Q|w||
W5|13 Nov|8:21 pm|Custom name charm|N|1|15|Q|w||
W5|13 Nov|9:32 pm|Pop Mart figure phone chain|P|1|12|Q|w||
W5|13 Nov|9:34 pm|Beaded phone chains (2 for RM18)|P|2|18|Q|w||
W5|13 Nov|9:38 pm|Beaded phone chains (2 for RM18)|P|2|18|Q|w||
W5|13 Nov|9:44 pm|Beaded key chains (3 for RM10)|K|3|10|C|w||
W5|13 Nov|10:24 pm|Custom name charm|N|1|15|C|w||
W5|13 Nov|10:44 pm|Beaded phone chain|P|1|18|C|w||
W5|13 Nov|11:44 pm|Custom name charm|N|1|15|Q|w||
W5|14 Nov|9:15 am|Custom name charm + small figure key chain (2 sets)|N|4|56|Q|e||MBSA Hari Penjaja, Dataran Kemerdekaan, 9 AM–2 PM, no rent
W5|14 Nov|10:30 am|Hello Kitty phone chain|P|1|10|Q|e||MBSA Hari Penjaja
W5|14 Nov|10:42 am|Kids bracelet|O|1|8|Q|e||MBSA Hari Penjaja
W5|14 Nov|11:53 am|Hello Kitty phone chain|P|1|10|T|e||MBSA Hari Penjaja
W5|14 Nov|12:05 pm|Beaded phone chain|P|1|10|C|e||MBSA Hari Penjaja
W5|14 Nov|12:27 pm|Hair accessories|H|2|10|Q|e||MBSA Hari Penjaja
W5|14 Nov|1:06 pm|Custom name charm|N|1|10|Q|e||MBSA Hari Penjaja
W5|14 Nov|1:45 pm|Bracelet + custom name charm|N|2|23|Q|e||MBSA Hari Penjaja
W5|14 Nov|7:30 pm|Mini custom name charms × 3 + Yuyee key chain|N|4|50|C|w||
W5|14 Nov|8:10 pm|Hand-painted phone chains (2 for RM18)|P|2|18|Q|w||
W5|14 Nov|8:24 pm|Key chain ("cap kapal")|K|1|18|Q|w||
W5|14 Nov|8:55 pm|Fancy Bear phone chain|P|1|18|Q|w||
W5|14 Nov|9:15 pm|Custom name charm (RM24) + bracelet (RM4)|N|2|28|Q|w||
W5|14 Nov|10:05 pm|Alphabet bead (1 pc) + kids bracelet|O|1|8|Q|w||
W5|14 Nov|10:47 pm|Cube custom name charms|N|2|10|Q|w||
W5|14 Nov|10:59 pm|Card pendant|K|1|4|C|w||
W5|14 Nov|11:27 pm|Small figure key chain|K|1|6|T|w||
W5|15 Nov|4:27 pm|Custom name charms × 8 (call order)|N|8|135|Q|p||Call order from a repeat customer
W6|20 Nov|6:30 pm|Cube custom name charm|N|1|8|C|w||Time corrected from 7:00 to 6:30 in notebook
W6|20 Nov|7:05 pm|Hand-painted phone chain|P|1|10|Q|w||
W6|20 Nov|7:33 pm|Phone charm ("UU" in notebook)|P|1|28|Q|w||Notebook: "UU p/charms"
W6|20 Nov|8:22 pm|Hair accessory + hand-painted phone chain + beaded phone chain|P|3|24|Q|w||
W6|20 Nov|9:40 pm|Custom name charm|N|1|20|Q|w||
W6|20 Nov|10:12 pm|Pendant card key chains × 3 + resin key chains × 3 + hair accessory|K|7|20|Q|w||Amount reads RM22 but the running total gives RM20
W6|20 Nov|10:59 pm|Mini custom name charm|N|1|12|Q|w||
W6|20 Nov|11:00 pm|Mini custom name charm|N|1|12|Q|w||
W6|20 Nov|11:08 pm|Custom name charm|N|1|24|Q|w||
W6|21 Nov|6:48 pm|Custom name charm|N|1|20|C|w||
W6|21 Nov|7:38 pm|Beaded phone chain + Tulip custom name charm|N|2|25|Q|w||
W6|21 Nov|7:45 pm|Kids bracelet|O|1|4|C|w||
W6|21 Nov|7:50 pm|Key chain combo|K|2|10|C|w||
W6|21 Nov|8:43 pm|Kids bracelet + name|O|1|6|Q|w||
W6|21 Nov|9:00 pm|Tulip custom name charm|N|1|15|Q|w||
W6|21 Nov|9:07 pm|Beaded phone chain|P|1|10|T|w||
W6|21 Nov|9:45 pm|Beaded phone chains (2 for RM18)|P|2|18|C|w||
W6|21 Nov|10:04 pm|Loopies custom name charms|N|2|24|Q|w||
W6|21 Nov|10:30 pm|Loopies custom name charm|N|1|14|Q|w||
W6|21 Nov|10:52 pm|Beaded phone chain|P|1|10|Q|w||
W6|21 Nov|11:25 pm|Fancy phone chain|P|1|18|Q|w||
W7|28 Nov|9:25 pm|Custom name charms|N|2|34|Q|w||
W7|28 Nov|9:39 pm|Hand-painted phone chain|P|1|10|Q|w||
W7|28 Nov|10:07 pm|Custom name charm|N|1|22|Q|w||
W7|28 Nov|10:12 pm|Kids bracelet|O|1|4|C|w||
W7|28 Nov|10:18 pm|Custom name charm + beaded phone chain|N|2|20|Q|w||
W7|28 Nov|11:01 pm|Custom name charms|N|2|34|Q|w||
W7|28 Nov|11:18 pm|Custom name charm|N|1|17|Q|w||Time written over; read as 11:18 PM
W8|4 Dec|7:00 pm|Custom name charm|N|1|17|C|w||
W8|4 Dec|7:59 pm|Kids bracelet|O|1|3|C|w||
W8|4 Dec|9:22 pm|Beaded phone chain|P|1|13|C|w||
W8|4 Dec|9:55 pm|Custom name charm|N|1|22|Q|w||
W8|4 Dec|10:01 pm|Resin key chain|K|1|6|Q|w||
W8|4 Dec|10:16 pm|Custom name charm|N|1|19|Q|w||
W8|4 Dec|10:40 pm|Loopies cube custom name charm|N|1|28|Q|w||
W8|5 Dec|6:23 pm|Alphabet bead 'A'|N|1|2|Q|w||
W8|5 Dec|7:34 pm|Kids bracelet|O|1|3|C|w||
W8|5 Dec|8:35 pm|Ready-made key chains (1 for RM4, 3 for RM10)|K|3|10|C|w||
W8|5 Dec|8:28 pm|Ready-made key chains + resin add-on|K|3|14|Q|w||Confirmed: 3 ready-made key chains with a resin add-on
W8|5 Dec|9:25 pm|Custom name charm + Loopies name charm|N|2|29|C|w||
W8|5 Dec|9:33 pm|Beaded phone chain|P|1|28|Q|w|D6|One customer, RM50 in total
W8|5 Dec|9:33 pm|Beaded phone chain|P|1|18|Q|w|D6|One customer, RM50 in total
W8|5 Dec|9:33 pm|Ready-made key chain|K|1|4|Q|w|D6|One customer, RM50 in total
W8|5 Dec|9:49 pm|Custom name charm|N|1|15|Q|w||
W8|5 Dec|10:09 pm|Hand-painted + beaded phone chains|P|5|45|Q|w||
W8|5 Dec|10:10 pm|Beaded phone chain|P|1|10|Q|w||
W8|5 Dec|10:35 pm|Custom name charms|N|2|32|Q|w||
W8|5 Dec|10:55 pm|Custom name charm|N|1|17|Q|w||
W8|5 Dec|11:24 pm|Key chain (RM6) + bracelet (RM4)|K|2|10|C|w||
W8|5 Dec|11:25 pm|Hair accessory|H|1|6|C|w||
W8|5 Dec|11:36 pm|Custom name charm + mini figure|N|2|25|Q|w||
W8|6 Dec|7:34 pm|Mini figure key chains|K|3|15|Q|w||
W8|6 Dec|8:43 pm|Hair accessory|H|1|6|Q|w||
W8|6 Dec|9:10 pm|Bracelet|O|1|4|C|w||
W8|6 Dec|9:45 pm|Custom name charms|N|2|30|Q|w||
W8|6 Dec|10:00 pm|Custom name charm|N|1|15|C|w||
W8|6 Dec|10:05 pm|Custom name charms|N|2|30|T|w||QR crossed out, TnG written
W8|6 Dec|10:25 pm|Simple key chain + beaded phone chains × 3|P|4|33|Q|w||
W8|6 Dec|10:34 pm|Beaded phone chain|P|1|10|Q|w||
"""

NIGHTS_HEAD = ["Date", "Weekend", "Venue", "Start", "End", "Hours", "Weather", "Payday", "Stall rent (RM)",
               "Walk-in revenue (RM)", "Phone orders (RM)", "Walk-in sales", "Pieces", "RM per hour", "Revenue after rent (RM)"]
# day | weekend | start | end | hours | weather | payday | rent | walk-in | phone | sales | pieces | rph | after rent
NIGHTS = """
16 Oct|W1|6:00 pm|12:00 am|6.0|Rain 7:40–9 PM|No|25|176|0|10|24|29.33|151
17 Oct|W1|6:30 pm|12:00 am|5.5|Rain all night|No|25|24|205|3|4|4.36|204
18 Oct|W1|6:30 pm|12:00 am|5.5|Dry|No|25|264|0|17|21|48.00|239
23 Oct|W2|6:30 pm|12:00 am|5.5|Drizzle to 8 PM, then clear|Government|25|246|0|14|20|44.73|221
24 Oct|W2|6:00 pm|11:45 pm|5.75|Clear|Government|25|136|0|8|13|23.65|111
25 Oct|W2|6:30 pm|11:30 pm|5.0|Clear|Government|25|303|0|12|25|60.60|278
30 Oct|W3|6:30 pm|12:00 am|5.5|Drizzle 7–8 PM|Private sector|25|155|0|8|13|28.18|130
31 Oct|W3|6:30 pm|12:00 am|5.5|Rain about 7:40–9 PM|Private sector|25|127|0|8|18|23.09|102
1 Nov|W3|6:00 pm|11:30 pm|5.5|Not recorded|Private sector|25|78|0|8|9|14.18|53
6 Nov|W4|8:30 pm|12:00 am|3.5|Rainy; opened late at 8:30 PM|No|25|111|0|7|7|31.71|86
7 Nov|W4|7:00 pm|12:00 am|5.0|Drizzle; rain from 10:20 PM|No|25|194|0|13|17|38.80|169
13 Nov|W5|6:00 pm|12:00 am|6.0|Clear|No|25|206|0|13|17|34.33|181
14 Nov|W5|7:00 pm|12:00 am|5.0|Light rain; trading continued|No|25|160|0|9|15|32.00|135
15 Nov|W5|4:00 pm|6:00 pm|2.0|Drizzle 4-6 PM|No|0|0|135|0|0|0.00|135
20 Nov|W6|6:30 pm|12:00 am|5.5|Rain 6–7 PM, then dry|No|25|158|0|9|17|28.73|133
21 Nov|W6|6:00 pm|12:00 am|6.0|Cloudy, dry|No|25|174|0|12|16|29.00|149
27 Nov|W7|7:00 pm|11:00 pm|4.0|Drizzle 5–11 PM; no sales|Government|25|0|0|0|0|0.00|(25)
28 Nov|W7|8:00 pm|12:00 am|4.0|Rain 5–8 PM, opened at 8 PM after the rain|Government|25|141|0|7|10|35.25|116
4 Dec|W8|6:45 pm|12:00 am|5.25|Sunny 6–7 PM; rain 7–8:30 PM, then clear|No|25|108|0|7|7|20.57|83
5 Dec|W8|6:00 pm|12:00 am|6.0|Clear|No|25|268|0|14|28|44.67|243
6 Dec|W8|6:30 pm|11:00 pm|4.5|Drizzle 8:30–11 PM; trading continued|No|25|143|0|8|15|31.78|118
11 Dec|W9|6:30 pm|12:00 am|5.5|Forecast: 85% rain chance for the day; 40–45% an hour 6 PM to midnight; 32°/25°|No|25|0|0|0|0||
12 Dec|W9|6:30 pm|12:00 am|5.5|Forecast: 85% rain chance for the day; 30–40% an hour 6 PM to midnight; 32°/25°|No|25|0|0|0|0||
"""

FORECAST_HEAD = ["Weekend", "Date", "Night", "Weather and payday assumed", "P10 (RM)", "Median (RM)", "P90 (RM)", "Actual walk-in (RM)", "Result"]
# weekend | day ('' for weekend total) | assumption | p10 | median | p90 | actual | result
FORECAST = """
W2|23 Oct|Government payday; 12–30% rain an hour|116|221|355|246|Within range
W2|24 Oct|Showers 25–40% an hour|91|185|311|136|Within range
W2|25 Oct|25–30% rain an hour|89|180|303|303|Within range
W2||Weekend forecast median only||606||685|Above median
W3|30 Oct|Private-sector payday; 20–35% rain an hour until about 10:30 PM|98|199|336|155|Within range
W3|31 Oct|0–15% rain an hour|130|237|378|127|Below range
W3|1 Nov|20–25% rain an hour; close 11:30 PM|87|183|315|78|Below range
W3||Payday weekend, 40,000 simulated weekends|449|640|867|360|Below range
W4|6 Nov|No payday; 40–50% rain an hour all evening|43|115|217|111|Within range
W4|7 Nov|No payday; 35–45% rain an hour, dry spell about 10 PM|58|133|239|194|Within range
W4||Two nights only (Fri and Sat), 40,000 simulated weekends|145|257|398|305|Within range
W5|13 Nov|No payday; 40–50% rain an hour all evening|48|120|222|206|Within range
W5|14 Nov|No payday; 30–40% rain an hour|64|140|245|160|Within range
W5||Two nights only (Fri and Sat), 40,000 simulated weekends|157|270|411|366|Within range
W6|20 Nov|Week before government payday, traffic cut 20%; ~35% rain an hour to 10 PM, then clearing|52|117|207|158|Within range
W6|21 Nov|Week before government payday, traffic cut 20%; 25–35% rain an hour|47|112|203|174|Within range
W6||Two nights (Fri and Sat), traffic cut 20%; without the cut the median is RM298|138|237|358|332|Within range
W7|27 Nov|First weekend after government payday (Wed 25 Nov): W2 payday spend and traffic (+13%); 70–80% rain an hour|27|98|211|0|No sales (below range)
W7|28 Nov|First weekend after government payday (Wed 25 Nov): W2 payday spend and traffic (+13%); 65–75% rain an hour|36|116|237|141|Within range
W7||Government payday weekend (paid Wed 25 Nov), two nights; a dry payday night would be about RM255|108|227|382|141|Within range
W9|11 Dec|No payday; 40–45% rain an hour all evening|62|133|227|0|Awaiting sales
W9|12 Dec|No payday; 30–40% rain an hour|67|140|236|0|Awaiting sales
W9||Two nights (Fri and Sat), 40,000 simulated weekends; 12% chance of reaching RM400|173|280|410|0|Awaiting sales
"""


def rows(block):
    return [line.split("|") for line in block.strip().splitlines()]


def build():
    sales = [["Date", "Time", "Item", "Product family", "Pieces", "Paid (RM)", "Payment", "Channel",
              "Sale no.", "Customer", "Notes", "Weekend", "Sale key"]]
    for i, r in enumerate(rows(SALES)):
        wk, d, t, item, fam, pcs, paid, pay, ch, sale_no, notes = r
        key = f"{wk}|{sale_no}" if sale_no else f"{wk}|R{i + 2}"
        sales.append([sheet_date(d), t, item, FAM[fam], pcs, paid, PAY[pay], CH[ch], sale_no, "", notes, wk, key])

    nights = [NIGHTS_HEAD]
    for r in rows(NIGHTS):
        d, wk, *rest = r
        nights.append([sheet_date(d), wk, "Subang Bestari", *rest])

    forecast = [FORECAST_HEAD]
    for r in rows(FORECAST):
        wk, d, assumption, *nums = r
        forecast.append([wk, sheet_date(d) if d else "", d and sheet_date(d)[:-5] or "Weekend total", assumption, *nums])

    out = {
        "asOf": AS_OF,
        "source": "CBS Command Centre Google Sheet (copy without customer names)",
        "tabs": {
            "Sales Log": {"values": sales},
            "Nights": {"values": nights},
            "Forecast": {"values": forecast},
            "Customers": {"values": [["Customer", "Contact", "First purchase", "Nights bought", "Total spent (RM)", "Last purchase", "Next follow-up", "Notes"]]},
        },
    }
    here = os.path.dirname(os.path.abspath(__file__))
    path = os.path.join(here, "..", "data", "snapshot.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"wrote {path}: {len(sales) - 1} sales, {len(nights) - 1} nights, {len(forecast) - 1} forecast rows")


if __name__ == "__main__":
    build()
