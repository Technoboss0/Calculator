# Khedut

A web app for farmers in India. The farmer sends one to three crop photos. The app names the likely pest or disease, says what to do today, lists medicines to ask for, and shows the best matching government schemes. It works in Hindi, Gujarati and English and can read the answer aloud.

## Run

Needs Node.js 22.9 or later.

```
npm install
npm start
```

Get a free key from [Google AI Studio](https://aistudio.google.com), run `npm run set-key` and paste it in. This checks the key and saves it in `.env`. Leave billing off to stay on the free plan. Open http://127.0.0.1:3000 in Chrome. Run the tests with `npm test`.

On Windows you can double-click `Start Khedut.cmd` instead of running `npm start`.

To use it on a phone, double-click `Khedut on phone.cmd` (or run `npm run phone`). It runs in the background and opens http://127.0.0.1:3001, which shows the QR code and a Stop button. This uses a temporary [Cloudflare quick tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) through `tools/cloudflared.exe`. The link has a secret code, works only while the computer is on, and changes each time it starts. It is for testing, not for a public launch.

## Permanent address

`render.yaml` in the repository root sets the app up on [Render](https://render.com)'s free plan. In Render choose New > Blueprint, pick this repository and enter `GEMINI_API_KEY` when asked. The free plan sleeps after 15 minutes without visitors, so the next visit can take about a minute to open. `HOURLY_LIMIT_PER_PERSON` and `DAILY_LIMIT` protect the free Google limit; change them in Render to match the limits shown in AI Studio.

## Android app

`npm run apk` builds `android/Khedut.apk` (needs a Java JDK, downloads the other tools once, does not need Android Studio). The app shows the web app and asks for its link the first time. Once there is a permanent address, `npm run apk -- https://your-address` builds one that opens it by itself. Raise `VERSION` in `android/build.js` for every APK you share. Back up `android/signing.p12` and `android/signing-password.txt` somewhere private: without them, phones will not accept updates.

## How it works

1. The page shrinks the photos in the browser.
2. `server.js` sends the photos to two different Google Gemini models at the same time (`lib/diagnose.js`): `gemini-helium`, with `gemini-3.6-flash` as its backup when Google is busy, and `gemini-3.5-flash-lite`. Set `GEMINI_MODEL` in `.env` to change the first one.
3. `lib/compare.js` compares the two answers. Medicine is shown only when both name the same problem on the same crop. If they differ, or only one model answers, the farmer sees "Not certain yet". Two models can still make the same mistake.
4. `lib/safety.js` removes banned and restricted pesticides, and removes all medicines when the diagnosis is not clear.
5. Scheme benefits, phone numbers and links come from `data/schemes.json`. The AI only chooses which schemes fit.

## Keep up to date

- `data/pesticides.json`: the base list is as on 31 March 2024, plus the September 2026 paraquat order. Compare it with the current list from ppqs.gov.in.
- `data/schemes.json`: scheme rules and rates change each year.

The filter knows what is banned. It does not check that a medicine is registered for the farmer's crop.

## Before real farmers use it

- Have a Krishi Vigyan Kendra or agriculture officer check answers on real photos.
- Have native speakers check the Hindi and Gujarati text.
- Keep `HOURLY_LIMIT_PER_PERSON` and `DAILY_LIMIT` set wherever the app is public.

## Free plan limits

- Google limits the number of requests per minute and per day. Each photo check uses at least two. Your limits are shown in AI Studio.
- Google may use free-plan photos and answers to improve its products, and people may review them.
- Google's terms (March 2026) require users of the API to be 18 or older and describe it as not for consumer use. Read them before a public launch. A paid plan also stops the use of photos for improvement.
