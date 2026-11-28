# ÉTOILE SWIMWEAR — "עודף משקל" 🧳
### סרטון שיווקי לטיול הגדול | 9:16 (רילס / טיקטוק / סטורי) | כ-22 שניות

---

## הקונספט בשורה אחת
חבורת חברות בצ'ק-אין, המזוודה עולה על המשקל — **32.4 ק״ג**. הפקידה מבקשת לפתוח ולהוציא דברים. פותחות — ומתפוצץ החוצה הר של בגדי ים צבעוניים (מהבדים שלך). אף אחת לא מוכנה לוותר על אף אחד. טשטוש הדרגתי ← **"טסה לטיול הגדול?"** ← המחירים ← הלוגו.

**הסגנון:** לא "פרסומת". נראה כמו סרטון שחברה צילמה בטלפון ברגע אמיתי ומצחיק — מצלמה ביד, תאורת פלורסנט של טרמינל, צחוקים אמיתיים, כתוביות בסגנון טיקטוק.

---

## מה יש בתיקייה

| קובץ | מה זה |
|---|---|
| `assets/fabrics/*.jpg` | 7 דוגמיות בד חתוכות מהתמונה שלך. **אותן מעלים ככלי ה-AI כתמונות רפרנס** |
| `assets/fabrics/00-all-fabrics-sheet.jpg` | כל הבדים בדף אחד (לכלים שמקבלים רק תמונת רפרנס אחת) |
| `assets/logo-white.png` / `logo-black.png` / `logo-cream.png` | הלוגו שלך על רקע שקוף |
| `assets/overlays/1-headline.png`, `2-prices.png`, `3-logo.png` | שכבות הסיום השקופות (לגרירה ל-CapCut) |
| `assets/overlays/endcard-all-layers.png` | כל הסיום בשכבה אחת |
| `make_ending.py` | סקריפט שמוסיף לסרטון הערוך את הסיום: טשטוש הדרגתי ← טקסט ← מחירים ← לוגו ← מוזיקה |
| `demo/ending-demo.mp4` | הדגמה של הסיום (על תמונת הבדים במקום הצילום האמיתי) |

---

## הדמויות (חשוב לשמור עקביות בין השוטים)
העתיקי את הבלוק הזה **לתחילת כל פרומפט** כדי שהבנות ייראו אותו הדבר בכל שוט:

```
Four Israeli female friends, age 21-23, just finished army service, going on their big post-army backpacking trip.
GIRL 1 (the suitcase owner): long dark curly hair, olive skin, oversized heather-grey hoodie, black bike shorts, white sneakers.
GIRL 2: straight light-brown hair in a claw clip, white tank top, baggy light-wash jeans, small gold hoops.
GIRL 3: shoulder-length dark wavy hair, backwards black baseball cap, open denim jacket over a black top.
GIRL 4: honey-blonde high ponytail, matching beige sweatsuit, neck pillow around her neck.
```

**סגנון הצילום (להוסיף לסוף כל פרומפט):**
```
Shot vertically on an iPhone by a friend, handheld with natural shake, 9:16, real candid moment,
flat fluorescent airport lighting, slight motion blur, no color grading, unpolished social-media footage,
natural skin texture, photorealistic, not cinematic, not an advertisement.
```

**נגטיב פרומפט (בכל כלי שמאפשר):**
```
animation, cartoon, CGI, 3D render, plastic skin, studio lighting, cinematic color grade, slow motion,
distorted faces, extra fingers, morphing bodies, warped text, airline logos, brand logos, watermark
```

---

## איך מייצרים — סדר העבודה המומלץ

1. **קודם תמונה, אחר כך וידאו.** לכל שוט מייצרים קודם פריים פתיחה (תמונה), ורק אז מנפישים אותה (Image-to-Video). כך שולטים בדמויות ובבגדי הים.
2. **כלים מומלצים לתמונות** (מקבלים תמונות רפרנס): Nano Banana (Gemini) / ChatGPT Images / Flux Kontext.
3. **כלים מומלצים לווידאו ריאליסטי:** Kling (מצב Elements: להעלות את דוגמיות הבדים + תמונת הדמויות), Google Veo (Flow), Sora, Runway.
4. **בגדי הים = הבדים שלך:** בשוט 4 ו-5 מעלים את `assets/fabrics/00-all-fabrics-sheet.jpg` (או את 7 הקבצים בנפרד) כרפרנס, וכותבים בפרומפט "use the exact fabrics from the reference images". מייצרים 4-6 גרסאות ובוחרים את זו שהדוגמאות בה הכי נאמנות.
5. **טיפ זהב:** כלי AI כמעט תמיד משבשים מספרים ומסכים. את ה-"32.4 ק״ג" על המשקל **מוסיפים בעריכה** כטקסט, ולא סומכים על ה-AI.
6. **אופציה היברידית (הכי אמינה למכירה):** את שוט 5 (הקלוז-אפ על בגדי הים) אפשר לצלם בעצמך — מזוודה פתוחה על הרצפה עם בגדי הים האמיתיים שלך, מלמעלה, ביד, באור פלורסנט. זה ייראה בדיוק כמו שאר הסרטון, והלקוחות יראו את המוצר האמיתי.

---

## התסריט — שוט אחר שוט

### שוט 1 — "התור" | 0:00–0:03 | הוק
**מה רואים:** מצלמת יד מאחורי הבנות בתור לדלפק הצ'ק-אין. בת 1 גוררת בקושי מזוודה ענקית מתפקעת, הרוכסן מתוח. החברות צוחקות. היא מרימה אותה בכוח על המסוע/משקל.
**כתובית על המסך (בעריכה):** `כשהמזוודה שלך יודעת משהו שאת לא` 💀
**סאונד:** רעש טרמינל, הכרזות ברקע, צחוקים.

🖼️ **פרומפט תמונה:**
```
[CHARACTERS BLOCK] Busy international airport departures hall, check-in counter with a luggage scale belt,
generic airline counter with no logos. GIRL 1 struggles to lift a huge overstuffed hard-shell pastel suitcase,
its zipper visibly straining, onto the luggage scale. GIRLS 2-4 stand behind her laughing, one holding passports.
Shot from behind and slightly to the side at chest height. [STYLE BLOCK]
```
🎬 **פרומפט וידאו:**
```
Handheld phone footage, slight shake. The curly-haired girl heaves the overstuffed suitcase onto the scale belt
with a grunt, it lands with a heavy thud and wobbles. Her friends burst out laughing, one films with her phone.
Realistic weight and physics, natural movement, 3 seconds.
```

---

### שוט 2 — "המשקל" | 0:03–0:05 | הטוויסט
**מה רואים:** קלוז-אפ על צג המשקל הדיגיטלי (את המספר מוסיפים בעריכה: **32.4 KG** באדום, אחרי שהוא "רץ" מ-0). הפקידה מרימה גבה לאט.
**כתובית:** `מגבלה: 23 ק״ג` 🙃
**סאונד:** "דינג" / באזר קומי קטן.

🖼️ **פרומפט תמונה:**
```
Close-up of a digital luggage scale display at an airport check-in counter, the red LED digits slightly out of focus,
behind it a female airline check-in agent in a plain navy uniform (no logos) looking at the screen,
one eyebrow raised. Handheld phone photo, fluorescent light, shallow depth from phone lens. [STYLE BLOCK]
```
🎬 **פרומפט וידאו:**
```
Handheld close-up, quick push in toward the scale display. The check-in agent slowly raises one eyebrow and
looks up at the girls with a deadpan expression. Subtle, natural, 2 seconds.
```

---

### שוט 3 — "התגובות" | 0:05–0:08 | הסלמה
**מה רואים:** הבנות מבינות. בת 1 מכסה את הפנים בידיים, בת 4 נשענת על החברה מרוב צחוק, בת 2 מצביעה עליה. הפקידה (מחוץ לפריים או בגב): "את צריכה לפתוח ולהוציא משהו."
**כתובית:** `"תוציאי משהו" 🫠`

🖼️ **פרומפט תמונה:**
```
[CHARACTERS BLOCK] Medium shot of the four friends at the check-in counter reacting: GIRL 1 covers her face
with both hands in embarrassment, GIRL 4 is doubled over laughing leaning on GIRL 3, GIRL 2 points at GIRL 1
grinning. Other travelers with trolleys blurred in the background. [STYLE BLOCK]
```
🎬 **פרומפט וידאו:**
```
Handheld phone footage, camera slightly shaky because the person filming is also laughing. The curly-haired girl
covers her face then peeks through her fingers, her friends laugh hysterically, genuine spontaneous reactions.
3 seconds.
```

---

### שוט 4 — "הפיצוץ" | 0:08–0:12 | השיא ⭐
**מה רואים:** המזוודה על הרצפה ליד הדלפק. בת 1 כורעת, פותחת את הרוכסן — והמכסה קופץ ממש לבד, ובגדי ים צבעוניים מתפרצים החוצה ונשפכים על רצפת הטרמינל. **רק בגדי ים — אין שם שום דבר אחר.**
**כתובית:** `מה יש לך שם??` → `...` → `רק בגדי ים 👙`
**סאונד:** "פופ" של הרוכסן + צרחה/צחוק של החברות. **פה נכנסת המוזיקה הקצבית.**

🖼️ **פרומפט תמונה (פריים פתיחה — מעלים איתו את דוגמיות הבדים!):**
```
[CHARACTERS BLOCK] An overstuffed hard-shell suitcase lying open on the shiny floor of an airport terminal next to
the check-in counter, EXPLODING with dozens of women's swimsuits spilling out onto the floor: triangle bikinis,
bandeau tops, high-cut one-pieces, ruffled bikini sets, halter tops. The swimsuits are made ONLY from the exact
fabrics in the reference images: blue-and-white plaid, solid navy, blush pink satin, cream with small black polka
dots, lime green, deep burgundy, and navy with large red polka dots. No other clothes in the suitcase.
GIRL 1 kneels beside it in shock, hands up, friends leaning in behind her. Top-down angle at 45 degrees,
handheld. [STYLE BLOCK]
```
🎬 **פרומפט וידאו:**
```
Handheld phone footage from above. The girl pulls the zipper around the suitcase, the lid bursts open on its own
from the pressure and a wave of colorful swimsuits springs out and tumbles onto the airport floor, realistic
lightweight stretch fabric physics, straps and ruffles flopping naturally. Friends scream and laugh.
Keep the fabric patterns exactly as in the reference. 4 seconds.
```

---

### שוט 5 — "אי אפשר לבחור" | 0:12–0:17 | הפואנטה
**מה רואים:** קאטים מהירים (כל אחד ~1 שנייה):
1. ידיים שולפות בגד ים בפסים משובצים כחולים, ואחריו עוד אחד ועוד אחד — אין סוף.
2. בת 1 מחזיקה שני בגדי ים מול המצלמה (נקודות אדומות על כחול + ורוד סאטן): "אני לא יכולה לבחור!"
3. בת 2 כבר מודדת חלק עליון מנומר בנקודות מעל הטי-שירט, מצטלמת סלפי.
4. בת 1 מחבקת את כל הערימה.
**כתובית:** `את איזה מהם להשאיר??` → `אף אחד.`

🖼️ **פרומפט תמונה (עם רפרנס הבדים):**
```
[CHARACTERS BLOCK] GIRL 1 sitting cross-legged on the airport floor surrounded by a pile of swimsuits made from
the exact reference fabrics, holding up two bikinis toward the camera: one navy with large red polka dots and one
blush pink satin, with an exaggerated torn, desperate expression. GIRL 2 behind her holds a cream black-polka-dot
bikini top against her t-shirt taking a selfie. Close medium shot, handheld. [STYLE BLOCK]
```
🎬 **פרומפט וידאו:**
```
Handheld phone footage. The girl looks back and forth between the two bikinis in her hands, then gives up and
hugs the whole pile of swimsuits to her chest, laughing. Her friend in the back poses with a bikini top for a
selfie. Fast, playful, natural. 4 seconds.
```

---

### שוט 6 — "הסיום" | 0:17–0:22 | טשטוש + מבצע + לוגו
**מה רואים:** ממשיך על הרגע האחרון של שוט 5 (הבנות צוחקות בערימת בגדי הים) — והתמונה **מיטשטשת בהדרגה** ומתכהה מעט. עולים בזה אחר זה:

> **טסה לטיול הגדול?**
> קחי את כולם. המזוודה כבר תסתדר
>
> מבצע הטיול הגדול
> **1 ב־250₪**
> **2 ב־400₪**
>
> *(הלוגו ÉTOILE בלבן, קטן ומעודן)*

התמונה נעצרת ~3 שניות על הסיום, המוזיקה דועכת.

---

## מוזיקה
- **קצב:** 115–128 BPM, פופ / האוס קיצי, שמח, עם "דרופ" שנכנס **בדיוק בפתיחת המזוודה** (שוט 4).
- **עד שוט 4:** רק סאונד אמיתי של שדה תעופה + צחוקים. זה מה שעושה את זה "אמיתי".
- **ברילס/טיקטוק אורגני:** הוסיפי סאונד טרנדי מתוך האפליקציה עצמה.
- **בממומן (מודעה):** רק מוזיקה ברישיון / Royalty-free (למשל מספריית המוזיקה של CapCut לשימוש מסחרי, Artlist, Epidemic Sound) — סאונדים טרנדיים מהאפליקציה לא תמיד מותרים במודעות.

---

## הרכבת הסיום

### אפשרות א' — אוטומטית (הסקריפט)
ערכי את שוטים 1–5 לסרטון אחד (`edit.mp4`), ואז:
```bash
python3 make_ending.py edit.mp4 final.mp4 --music track.mp3 --keep-audio
```
- `--keep-audio` שומר את הסאונד המקורי (צחוקים, טרמינל) מתחת למוזיקה
- `--blur-start 1.8` — כמה שניות לפני סוף הצילום מתחיל הטשטוש
- `--hold 3` — כמה שניות הסיום נשאר על המסך
- הטקסטים (כותרת/מחירים) מוגדרים בראש הקובץ `make_ending.py` וקל לשנות אותם

### אפשרות ב' — ידנית ב-CapCut
1. בסוף הקליפ האחרון: **Effects → Basic → Blur** (או Adjust → Blur עם Keyframes מ-0 ל-~60 במשך 1.5 שנ'), והורדת Brightness ב-~15.
2. הקפאת הפריים האחרון (**Freeze**) ל-3 שניות.
3. גרירת `1-headline.png`, `2-prices.png`, `3-logo.png` כ-Overlay, כל אחד בגודל מסך מלא, עם **Fade In** של 0.8 שנ', בהפרש של ~0.7 שנ' ביניהם.

---

## צ'קליסט לפני פרסום
- [ ] הבנות נראות אותו הדבר בכל השוטים (אותם בגדים/שיער)
- [ ] בגדי הים בשוטים 4–5 בדוגמאות של הבדים שלך (משובץ, נקודות, ורוד, ליים, בורדו, נייבי)
- [ ] אין לוגואים של חברות תעופה / טקסטים משובשים בפריים
- [ ] המספר 32.4 על המשקל נוסף בעריכה וקריא
- [ ] הכתוביות לא נמצאות ב-15% התחתונים של המסך (שם יושב הממשק של אינסטגרם/טיקטוק)
- [ ] מוזיקה עם זכויות מתאימות אם זה ממומן
