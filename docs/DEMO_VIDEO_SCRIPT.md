# Demo video script: Dihadi Diary (target 2:45, hard limit 3:00)

Format: screen recording of the app in Chrome (phone-sized window), with your voice. You speak to the app in Hindi, and your voice-over to the judges is in English (or Hinglish if you prefer). Upload to YouTube as **Unlisted**. Vimeo and Google Drive links are rejected.

Built with the dopamine-loop structure: one outer question held to the end, five inner loops, a new question every 15–30 seconds.

## Loop map

**Outer loop**
- Stakes: Ramesh, a shuttering worker in Gurugram, is owed ₹3,600 for 9 days. The contractor stopped picking up, and nothing is written down.
- Big question: *Can Ramesh prove what he's owed, just by speaking?*
- Head fake: you expect a form or app he has to type into. Instead he never types a word, and the contractor ends up confirming the record in his own voice.
- Payoff (at the end): a dated record, partly verified by the contractor, ready for a helpline.

| # | Stakes | Question | Viewer expects (A) | Head fake (B) | Re-hook line |
|---|---|---|---|---|---|
| 1 | Today's wages | Can a phone understand a labourer's sentence? | It just writes down what he said | It pulls out contractor, site, agreed, paid and balance, then asks "सही है?" | "But what if it hears the number wrong?" |
| 2 | A wrong amount means a wrong record | How do you fix it without typing? | He retypes the number | He says "सात सौ नहीं, छह सौ" and only that number changes | "Now the hard part: will the contractor agree?" |
| 3 | The contractor's word against his | Will a thekedar ever confirm? | The contractor ignores it | He hears it in Hindi, says "हाँ, सही है", and Ramesh's phone shows Verified | "And if he still doesn't pay?" |
| 4 | ₹3,600 unpaid | What can Ramesh actually do? | Nothing; it's his word against his | One sentence builds a printable Hindi + English record | "These 9 days unlock one more thing." |
| 5 | Welfare he's missing | What else are these days worth? | Nothing beyond wages | They count toward the 90 days needed for a construction-worker labour card | "Here's how it's built, with zero API keys." |

## Before you record (10 minutes)

1. Run `docker compose up` and open `http://localhost:3000/?en` in Chrome. The `?en` shows English subtitles under every reply, so judges understand the Hindi.
2. Menu ⋯ → **Reset demo**. That gives Ramesh 8 days with Pappu, ₹3,200 due, and 73 work days.
3. Make the Chrome window phone-sized: press F12 → device toolbar → choose "Pixel 7", then close DevTools. Or just make the window narrow.
4. Turn on system audio capture, so the app's spoken replies are recorded too. Windows: Xbox Game Bar (Win + Alt + R) records the window with sound; OBS also works.
5. Do one dry run, then Reset demo again before the real take.
6. Keep the contractor link: when it appears in loop 3, click "ठेकेदार का पेज (डेमो)". It opens in a new tab that plays the contractor's side.

## Beat sheet

| Time | Beat | Voice-over (to judges) | You say to the app / do | On screen |
|---|---|---|---|---|
| 0:00–0:12 | [STAKES] [QUESTION] | "This is Ramesh. He works shuttering at a Gurugram site. His contractor owes him ₹3,600 for 9 days, and has stopped picking up. Nothing was written down. Can Ramesh prove what he's owed, just by speaking?" | (show the home screen) | Dihadi home: Due ₹3,200 · 73 days |
| 0:12–0:20 | context | "In India, wage deals at labour chowks are spoken. In one Ernakulam adalat, 34 of 38 wage cases were sent back for lack of evidence." | — | Caption: 34 of 38 cases: no evidence |
| 0:20–0:45 | Loop 1 [STAKES] [QUESTION] → [HEAD FAKE] | "Every evening, he just talks." | Tap mic: **"आज सेक्टर 62 वाली साइट पे पप्पू ठेकेदार के साथ शटरिंग किया, सात सौ तय था, तीन सौ मिला"** | Read-back card: 700 तय, 300 मिले, 400 बाकी, spoken aloud |
| 0:45–0:50 | [RE-HOOK] | "It didn't just transcribe. It understood the deal. But what if it hears the number wrong?" | — | Highlight ₹700 on the card |
| 0:50–1:05 | Loop 2 [HEAD FAKE] | "No typing. He corrects it the way he'd correct a person." | Tap mic: **"सात सौ नहीं, छह सौ"**, then **"छह सौ नहीं, सात सौ"**, then **"हाँ"** | Card updates; "सेव हो गया" |
| 1:05–1:10 | [RE-HOOK] | "Now the hard part: will the contractor agree?" | — | "पप्पू ठेकेदार को पुष्टि के लिए भेजूँ?" |
| 1:10–1:40 | Loop 3 [HEAD FAKE] | "Dihadi sends it to the contractor on WhatsApp. He doesn't need the app. He just listens, and answers." | Say **"हाँ"** → click "ठेकेदार का पेज (डेमो)" → on that page tap mic: **"हाँ, सही है"** → switch back to Ramesh's tab | Contractor page speaks the entry; "धन्यवाद, पुष्टि हो गई"; Ramesh's phone: "पप्पू ठेकेदार ने … पुष्टि की" |
| 1:40–1:45 | [RE-HOOK] | "Two voices, one record. And if he still doesn't pay?" | — | Ledger tab: green Verified pill |
| 1:45–2:10 | Loop 4 [HEAD FAKE] | "One sentence." | Tap mic: **"पप्पू पे कितना बाकी है?"** → then **"पैसा नहीं मिल रहा"** → **"हाँ"** → click "हिसाब देखें / प्रिंट" | "9 दिन का 3,600 बाकी"; record page in Hindi + English |
| 2:10–2:15 | [RE-HOOK] | "Ready for India Labourline or the labour office. But these days unlock one more thing." | — | Scroll the record: dates, Verified, total ₹3,600 |
| 2:15–2:30 | Loop 5 [HEAD FAKE] | "A construction-worker welfare card needs proof of 90 days' work." | Tap mic: **"लेबर कार्ड के लिए कितने दिन हुए?"** | "इस साल 74 दिन… 16 दिन और" |
| 2:30–2:45 | Payoff + how it's built | "So yes: Ramesh proved it, by voice, and his contractor confirmed it in his own words. It runs with one command, no API keys: Chrome's speech recognition in Hindi, our own Hinglish and Devanagari parser, and 42 automated tests. Next: WhatsApp voice notes and more languages. This is Dihadi Diary." | — | Ledger with Verified pills · caption "docker compose up · no keys" |

Total: about 2:45. If you run long, cut the "छह सौ नहीं, सात सौ" step in loop 2, or the balance question in loop 4.

## Tips

- Speak to the app naturally, at normal speed, about 20 cm from the mic. If it mishears, keep the take; the read-back and correction show off the error handling.
- Don't speed up the footage; judges want to see that it really works.
- Title suggestion: "Dihadi Diary: voice wage diary for daily-wage workers (Scaler × Wispr Flow Round 2)". In the description, paste the GitHub link and the line "Demo data: one sample worker. Runs with docker compose up, no keys."
- Check the final video is **3:00 or less** and set to **Unlisted**, not Private.
