# Autopilot Social

A social media autopilot: it writes and schedules posts across 10 platforms, writes serialized fiction and releases it a part a day, grows your audience within safe daily limits, learns a creator's style, and cuts stream clips.

## What's in this folder

| File | What it is |
|---|---|
| `public/index.html` | The whole app in one file. Works on its own. |
| `server.js` | Optional small server that turns on AI writing (Claude). No packages to install. |
| `youtube.js` | Used by the server: uploads story videos to your YouTube channel. |
| `voice.js` | Used by the server: the story narrator's voice, offline (Piper or your computer's voices) or online (ElevenLabs, OpenAI or Google). |
| `scripts/get-voice.js` | `npm run get-voice`: downloads Piper, a free offline narrator voice. |
| `cloud.js` | Used by the server: keeps your data, encrypted, in your GitHub repo for the cloud autopilot. |
| `scripts/cloud-run.js`, `.github/workflows/autopilot.yml` | The cloud autopilot: GitHub runs the app every hour, even when your computer is off. |
| `package.json` | Lets hosts like Render or Railway start the server. |
| `.env.example` | Where your API key goes. |

## Option A — Quickest: static hosting (no AI)

The app runs fully in the browser. Without the server it writes posts from built-in templates instead of AI.

- **Netlify:** go to app.netlify.com/drop and drag the `public` folder in.
- **Vercel:** `npx vercel public`
- **GitHub Pages:** push the contents of `public/` to a repo and turn on Pages.
- **cPanel / shared hosting (e.g. Whogohost, Truehost):** upload `public/index.html` to `public_html`.

## Option B — Full version with AI writing

Needs Node.js 18 or newer and one AI key:
- **Free:** a Google Gemini key. Go to aistudio.google.com, sign in with your Google account and click **Get API key**. No card needed, and the free allowance covers daily posts and stories.
- **Paid:** an Anthropic (Claude) key from console.anthropic.com. If both keys are set, Claude is used.

1. Copy `.env.example` to `.env` and paste your key after `GEMINI_API_KEY=` (or `ANTHROPIC_API_KEY=`).
2. Run `npm start`
3. Open http://localhost:3000

**Deploy on Render or Railway:** create a new Web Service from this folder (or a GitHub repo of it), set the start command to `npm start`, and add `GEMINI_API_KEY` (free) or `ANTHROPIC_API_KEY` as an environment variable. The app will use AI for posts, rewrites, style analysis, growth ideas and clip captions.

Keep your API key on the server only. Never put it in `index.html`.

## Story studio (serialized fiction)

Open **Story studio** to run story accounts on autopilot.

1. **Plan a series.** Pick a genre, or "Next in my rotation". Add a setting and, if you like, a seed idea. Choose 7–50 parts, the part length (short, long or epic), the rating and the language (Pidgin works too). The AI writes a series bible: title, characters with looks for consistent pictures, the world, and a part-by-part plan with twists at 25%, 50% and 75%.
2. **Parts are written ahead.** Each part follows the plan and a running "story so far", opens with a hook, includes an epic quotable line and ends on a cliffhanger. Autopilot keeps 1–5 parts written ahead.
3. **Each platform gets its own format.**
   - **X and Threads:** a thread of 8–15 posts.
   - **TikTok, Instagram Reels, YouTube Shorts and Snapchat:** a caption plus a vertical video. Open **Video** on a part to preview it with sound, then **Export video**. Every scene gets an AI picture, a genre soundtrack plays underneath and each beat gets a sound effect (impact, heartbeat, thunder, riser and more). You can change any line or sound, or drop in your own picture. See **Cinematic and cartoon narrated videos** below.
   - **Facebook, Telegram and LinkedIn:** the full text, split into follow-ups when it's too long.
4. **When a series ends,** a new one starts in the next genre of your rotation (you can turn this off).

Tips:
- Turn on each platform's **AI-generated content** label when you post. TikTok requires it for AI images.
- Add a trending sound inside TikTok on top of the exported video for extra reach. Keep its volume low so the story's effects still land.
- Video export records in real time, so a 50-second part takes 50 seconds. Use Chrome or Edge on a computer and keep the tab visible. Chrome saves H.264 MP4 files; browsers that can't do that save WebM.
- With **"Accounts running a story post only the story"** turned on, those accounts stop getting regular tips posts.

Story writing needs the server with your API key (Option B). Without it, the studio still works but writes short template parts. Long parts use larger AI replies, so each part costs a few cents of API usage.

**Pictures:** the server fetches them from the free Pollinations image service (`/api/image`). To use a different image API, set `IMAGE_API_URL` in `.env`, using `{prompt}` and `{seed}` as placeholders, plus `IMAGE_API_TOKEN` if it needs a key. If a picture can't load, that scene uses animated mood art instead, and the video still exports.

## Create only mode (you post yourself)

In **Story studio → Story autopilot**, set **What the bot does** to **Create only**. The bot then writes story parts and makes the videos, but never queues or posts anything, YouTube included. The switch at the top right says **Create only**.

1. Plan a series. With the autopilot switched on, the bot keeps the **Keep written ahead** number of parts ready. You can also click **Write Part N now** at any time.
2. Open a part's **Video**, then **Export video**. The MP4 is named after the series and part, such as `danfo-13-part-2.mp4`.
3. Under the video, pick a platform in **Caption for** and click **Copy caption**. TikTok, Instagram and Shorts get a caption with hashtags. YouTube gets a title and description. X and Threads get a numbered thread.
4. Post it yourself, and use the platform's own scheduler if you like.

Exporting a part marks it **Saved**. You can also click **Mark saved** on a part you posted as text. The bot writes new parts ahead of your saved ones. Posts already in the queue stay there but don't go out while Create only is on. Switch back to **Create and post on schedule** whenever you want the bot to post for you.

## Cinematic and cartoon narrated videos

Under **Story autopilot**, **Video style** picks how story videos are built:

- **Cinematic** (default) follows the structure that holds viewers on short-form video:
  1. **Hook (first 3 seconds):** the most shocking line of the part, with a punch-in and a hit. The AI writes it; you can edit it under **Opening hook**.
  2. **Title card**, then for Part 2 onward a quick **"Previously"** recap.
  3. **Build-up** scenes, then a **twist** (screen shake and a stinger) and a **cliffhanger** (slow push-in and a riser).
  4. **Follow card** for the next part.

  Each scene has a beat (Build-up, Twist, Cliffhanger), a **Narrator says** line and an **On screen** line you can edit.
- **Cartoon** uses the same structure, drawn as a motion comic. Pick the look under **Cartoon look**: Cartoon, Anime, Comic book or 3D animated. Every scene's picture is drawn in that style, keeping the characters' looks the same from scene to scene.
  - Each scene sits in a tilted comic panel over a soft, blurred copy of the picture. Panels bounce in, bob gently, shake on the twist, push in on the cliffhanger and pulse on a heartbeat.
  - A character's quoted line (anything in quotation marks) pops up in a speech bubble.
  - Comic sound words burst in to match the scene's sound: BOOM!, WHOOSH!, BA-DUM, KRA-KOOM!, DING! and BZZZT!.
  - Rain falls on rain scenes, lightning flashes on thunder, and the screen pulses red on a heartbeat.

  Changing the look draws new pictures; pictures you added yourself stay with the look you added them in.
- **Classic** is the earlier style: the story line types onto the screen over music and effects.

**Narrator voice.** A narrator reads the hook, recap and every scene, and captions light up word by word (TikTok style). Music and effects duck under the voice, and each scene lasts as long as its narration. Pick the voice under **Narrator**.

**Emotional narration.** Each scene has a mood (eerie, tense, sad, action and so on) and a beat, and the narrator follows them. It's hushed and slow on eerie or sad scenes, quicker in action, and holds longer pauses before the twist and the cliffhanger. Offline voices change pace and pauses. Online voices also change tone: OpenAI gets a direction for each line, ElevenLabs reads more expressively on dramatic beats, and Google changes pitch. Change a scene's mood in the Video panel to change how it's read.

## Book studio: write a full novel

Open **Book studio**, describe your story's background (a few lines or pages of notes), choose the number of chapters (3 to 150), the chapter length (about 1,500 to 6,000 words), the genre, setting, point of view, tense, audience, language and characters, and press **Plan my book**. The bot plans the whole novel: title, back-cover blurb, characters with their arcs, the story in acts and a chapter-by-chapter outline. Read the plan, change any chapter with **Edit plan**, then press **Write the whole book**.

Every chapter is written in full, in sections of about 2,000 words. Before each one the bot is given the plan, a summary of every earlier chapter, running continuity notes (names, places, secrets and who knows what) and the last lines written, so the story stays consistent from the first page to the last. You can stop at any time and press **Keep writing to the end** later, read chapters as they finish, or rewrite any chapter.

Download the book as **Word**, **PDF** (print, then Save as PDF), **eBook (EPUB)** for Kindle, Google Play Books and Apple Books, or **Text**.

Book writing needs AI (the free Gemini key works). Keep the tab open while it writes: each chapter takes about 1 to 3 minutes. Free AI keys have a daily limit, so a very long book may need to be finished over more than one day; press **Keep writing to the end** to carry on. Books are kept in the browser you wrote them in, so export them when they're done.

**Storyteller narration.** The narrator reads like a storyteller holding a crowd: lively pace, short breaths at commas and dashes, a real pause at "…", and only a brief beat between scenes (a little longer before a twist or the cliffhanger). Silence the voices add at the start and end of each line is trimmed, so the story flows. Parts are written for the ear, in full sentences with clear punctuation.

**Video length.** Under **Story autopilot**, **Video length** sets how long each part's video runs: 1½ to 2 minutes (5 to 6 scenes), about 3 minutes (7 to 8, the default) or about 4 minutes (9 to 10). Each scene is narrated at length (40 to 85 words) from the story itself, so fewer pictures are needed. No part runs under a minute: if the narration is short, each scene is held a little longer. It applies to parts written after you change it. Every scene gets its own picture, and the free picture service makes about one a minute, so a long part's first play takes a while.

**Characters.** When you start a series, pick the cast's **Background** (matches the setting, a diverse mix, West African, African, Black diaspora, South Asian, East Asian, Latino, Middle Eastern or European), the **Main character** (a woman, a man, or two leads) and their **Ages**. The bot writes the characters that way and describes their looks so every picture matches.

**Posting stories as text.** Press **Read** on any part and then **Copy full story** to get the title, the full story, the teaser and hashtags, ready to paste into Facebook, Telegram or WhatsApp. **Download stories as text** on a series page saves every part as a text file in one ZIP, with a schedule.csv. The AI writes every part as a finished, carefully punctuated story, in natural language with real detail, because it's posted as-is.

**Without an AI key the stories are templates.** They're short (about 150 words) and read robotically. Add a free Gemini key (see above) for real, detailed stories.

**Bulk download.** Open a series and press **Download new videos** (parts you haven't saved yet) or **Download all videos**. The bot records each part in turn, then saves one ZIP with every video, a caption file for each part and `schedule.csv`, which opens in Excel or Google Sheets and lists a suggested post time for each part at your series posting times. Keep the tab open and visible while it works. **Write 5 more parts** writes several parts in a row first.

**Free offline voices (no account, no key).** These run on your own computer, so nothing is sent anywhere and nothing is charged:

- **Piper** sounds natural, close to the paid services. Install it once from the app's folder:
  ```
  npm run get-voice
  ```
  This downloads Piper (about 25 MB) and two voices (about 180 MB) into a `piper` folder, then tests them. Restart the server, and **Ryan** (male) and **Lessac** (female) appear under **Narrator**, marked *(offline)*. To add more voices, name them, for example `npm run get-voice -- en_US-john-medium en_US-kristin-medium`. Some good storytellers that work with this Piper:
  - `en_US-ryan-high` (male)
  - `en_US-lessac-high` (female)
  - `en_US-john-medium` (male)
  - `en_US-norman-medium` (male)
  - `en_US-kristin-medium` (female)
  - `en_GB-alan-low` (British male)
  - `en_GB-southern_english_female-low` (British female)

  Some voices on the Piper page were remade for a newer Piper and won't work here; `npm run get-voice` skips those and tells you.

  The full list, with samples, is on the Piper voices page (huggingface.co/rhasspy/piper-voices). Each voice lists its licence there.
- **Your computer's own voices** work with no setup: the voices built into Windows, the macOS voices, or eSpeak on Linux (if it's installed). They sound more robotic than Piper.

The cloud autopilot installs Piper by itself, so cloud-made videos get the offline narrator too.

**Online voices** sound the most expressive and cost a little per part. Add one of these to `.env`, then restart the server:

| Service | `.env` line | Notes |
| --- | --- | --- |
| ElevenLabs | `ELEVENLABS_API_KEY=...` | Most natural, emotional storytelling voices. Your own and cloned voices show up in the list. |
| OpenAI | `OPENAI_API_KEY=...` | Good voices at a low price. Uses `gpt-4o-mini-tts` with storyteller directions. |
| Google Cloud | `GOOGLE_TTS_API_KEY=...` | Neural2 voices; turn on the Text-to-Speech API for the key's project. |

Online voices are listed first under **Narrator**, then the offline ones. If you set more than one online service, ElevenLabs is used first, then OpenAI, then Google. To choose, set `TTS_PROVIDER=elevenlabs`, `openai` or `google`. Optional: `OPENAI_TTS_MODEL` and `ELEVENLABS_MODEL` change the voice model.

A part has about 8–10 short clips (a few hundred words in total), so narration costs a few cents per part or less. Check the service's pricing page. The server keeps recent clips in memory, so previewing and then exporting the same part doesn't pay twice. With no voice at all, cinematic and cartoon videos still work: the lines appear on screen with no narrator. Narration runs only through your own server (Option B), not in the Claude preview page.

When the app is hosted online, set `APP_KEY` (see the YouTube section) so strangers can't use your voice credits.

## Automatic YouTube uploads

With the server running, the bot can upload each story part to your YouTube channel as a Short. It uses YouTube's official upload API. You sign in with Google once, and the server keeps that access in `.youtube-token.json`, which never leaves your computer or server.

### One-time setup (about 15 minutes)

1. Go to console.cloud.google.com and create a project, for example "Autopilot Social".
2. Open **APIs & Services → Library**, search for **YouTube Data API v3** and click **Enable**.
3. Open **Google Auth Platform** (called **OAuth consent screen** in some accounts):
   - App name: anything. Support and contact email: your email.
   - Audience: **External**. Under **Test users**, add the Google account that owns your channel.
4. Open **Clients** (or **Credentials → Create credentials → OAuth client ID**):
   - Application type: **Web application**.
   - Under **Authorized redirect URIs**, add `http://localhost:3000/api/youtube/callback`. If you host the app online, also add `https://YOUR-APP-ADDRESS/api/youtube/callback`.
   - Copy the **Client ID** and **Client secret**.
5. Put both in your `.env` file:
   ```
   YOUTUBE_CLIENT_ID=...
   YOUTUBE_CLIENT_SECRET=...
   ```
6. Restart the server (`npm start`) and open **http://localhost:3000**. Use `localhost`, not `127.0.0.1`, because Google checks that the address matches step 4 exactly.
7. Go to **Accounts → YouTube uploads → Connect YouTube channel** and sign in. Google will warn that the app isn't verified. It's your own app, so click **Continue**.

### How it works

- Make a story series that includes **YouTube Shorts** in its platforms.
- The bot makes each part's video in your browser tab, then uploads it. Keep the tab open and visible on a computer, in Chrome or Edge. A video takes about as long to make as it is to watch.
- Parts are uploaded up to 36 hours early. YouTube itself makes them public at the part's posting time, so the tab doesn't need to be open at that moment.
- While **"Hold new posts for my review"** is on, a part is only uploaded after you approve it in the Post queue.
- Each video is labelled as altered or synthetic content, which YouTube requires for realistic AI pictures. You can change this, and the visibility, in the YouTube uploads panel.
- You can also upload a part yourself: open its **Video** in Story studio and click **Upload to YouTube**.

### Limits to know

- **Videos stay private until Google audits your project.** YouTube locks videos uploaded through a new, unaudited API project as private. To lift this, fill in Google's free "YouTube API Services Audit and Quota Extension" form for your project. Until it's approved, the bot still works, but your videos won't be public.
- **About 6 uploads a day.** New projects get 10,000 API units a day and each upload costs about 1,600. The same form can ask for more.
- **Weekly sign-in while in testing.** While your Google project's publishing status is "Testing", Google ends the sign-in after 7 days and you'll need to click Connect again. Setting it to "In production" in Google Auth Platform stops that.

### When the app is hosted online

- Set `APP_KEY` to a long random password. Without it, YouTube can only be managed from the computer running the server. The app asks for this key once per browser.
- Set `PUBLIC_URL` to your app's address, for example `https://my-autopilot.onrender.com`.
- Hosts like Render wipe files when they redeploy, so you'll need to connect YouTube again after each deploy. To avoid that, attach a persistent disk and set `YOUTUBE_TOKEN_FILE` to a path on it.

## Cloud autopilot (free, runs while your computer is off)

GitHub runs the app for you every hour on its free servers (GitHub Actions). Each run publishes due posts, writes story parts ahead, makes the videos (narration included) and uploads them to YouTube, scheduled to go public at each part's posting time. A run with nothing to do takes about a minute.

Your queue, stories and settings are kept in one encrypted file on a branch of your repo called `autopilot-data`. It's locked with a password you choose, so nobody can read it, even in a public repo. Browsers linked to the cloud share that copy: changes you make reach the cloud within seconds, and the cloud's work shows up in the app within a minute. While it's on, browsers don't post by themselves, so nothing goes out twice.

**Cost:** the hosting is free. Public repos get unlimited Actions minutes. Private repos get 2,000 free minutes a month; hourly runs use roughly 1,000–1,500, so change the schedule in `.github/workflows/autopilot.yml` to every 2 hours (`"23 */2 * * *"`) if your repo is private. AI writing (Claude) and narration (ElevenLabs and others) cost what they cost on your own computer. Without them, the cloud uses the built-in templates and no narrator.

### Setup (about 15 minutes)

1. **Pick a data password.** Make up a long random one (30+ characters). This is your `CLOUD_SECRET`. Keep a copy somewhere safe: without it, the cloud copy can't be opened.
2. **Connect YouTube on your computer first** (see "Automatic YouTube uploads"). That creates the file `.youtube-token.json` next to `server.js`.
3. **Make YouTube's sign-in last.** In Google Cloud, open **Google Auth Platform → Audience** and click **Publish app** so the status is **In production**. While it says "Testing", Google ends the sign-in after 7 days and cloud uploads stop. After publishing, disconnect and connect YouTube again in the app to get a long-lasting sign-in. (Google may show a "Google hasn't verified this app" warning. That's expected for your own app: click **Continue**.)
4. **Add the secrets on GitHub.** In your repo, open **Settings → Secrets and variables → Actions → New repository secret**, and add:

   | Secret | Value |
   | --- | --- |
   | `CLOUD_SECRET` | your data password from step 1 |
   | `GEMINI_API_KEY` or `ANTHROPIC_API_KEY` | your free Gemini key or your Claude key, for AI writing |
   | `ELEVENLABS_API_KEY` (or `OPENAI_API_KEY` / `GOOGLE_TTS_API_KEY`) | for the narrator (optional) |
   | `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` | the same as in your `.env` |
   | `YOUTUBE_TOKEN` | the whole contents of `.youtube-token.json` from step 2 |

   Optional: `CLAUDE_MODEL`, `GEMINI_MODEL`, `TTS_PROVIDER`, `IMAGE_API_URL`, `IMAGE_API_TOKEN`. GitHub never shows secrets again after you save them, and they never appear in the logs.
5. **Give your own server access to the cloud copy.** Make a GitHub token: **your profile picture → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Under **Repository access**, choose **Only select repositories** and pick this repo. Under **Permissions → Repository permissions**, set **Contents** to **Read and write**. Then add these to your `.env` (or to your host's environment variables), and restart the server:
   ```
   CLOUD_SECRET=the same data password
   CLOUD_TOKEN=the token you just made
   CLOUD_REPO=your-github-name/your-repo-name
   ```
6. **Turn it on.** Open the app from your server, go to **Accounts → Cloud autopilot** and click **Turn on cloud autopilot**. This sends your current data to the cloud.
7. **Test it.** On GitHub, open the **Actions** tab (click **Enable workflows** if GitHub asks), choose **Cloud autopilot**, then **Run workflow**. Open the run to see what it did. After that it runs by itself every hour.

### Good to know

- **Another computer or browser:** set up the server there the same way (step 5), open **Accounts → Cloud autopilot** and click **Use the cloud copy here**.
- **Turning it off:** untick **Run the autopilot in the cloud** in the app. Runs still start every hour, but they stop right away. To stop the runs completely, open **Actions → Cloud autopilot → ⋯ → Disable workflow**.
- **Timing:** GitHub can start scheduled runs a few minutes late, and demo posts go out at the first run after their time. YouTube videos are uploaded up to 36 hours early and go public at their exact time.
- **Pictures you add by hand** stay in the browser you added them in, so cloud-made videos use AI pictures or mood art for those scenes.
- **If GitHub pauses the schedule** (it does this to repos with no activity for 60 days), the Actions tab shows a button to turn it back on.
- **A run failed?** Open it in the Actions tab. The last lines say what happened, such as a missing secret or an expired YouTube sign-in.

## Where data is saved

Everything (brief, queue, accounts, clips) is saved in the browser's local storage on the device you use. Clearing browser data clears it. With the cloud autopilot on, there's also an encrypted copy in your GitHub repo that every linked browser shares.

## Demo mode and live posting

Linked accounts run in **demo mode**: posts are scheduled, "published" and logged inside the app, but not sent to the real platforms. Live posting needs each platform's official API connected through the server:

- Instagram, Facebook, Threads — Meta Graph API (one Meta developer app covers all three)
- X — X API (paid tier for posting)
- TikTok — Content Posting API (needs app review)
- LinkedIn — Share on LinkedIn / Community Management API
- YouTube Shorts — YouTube Data API
- Pinterest, Telegram — their own APIs (Telegram's bot API is the easiest)

Without the cloud autopilot, the autopilot only runs while the app is open in a browser tab. Turn on the cloud autopilot (below) to keep it running while your computer is off.

## Safety notes

- Growth actions are capped per day and spaced out, because platforms ban accounts that follow or comment too fast.
- Style inspiration writes original posts; it never reposts another creator's words.
- Clips from streamers who haven't given permission are blocked from posting. Always keep the credit line.
