# PhySketch Lab on Google Play

This folder holds everything the Play Console asks for. The package to upload is `../dist/PhySketch-Lab-0.2-alpha.aab`, made by `npm run build` in the `android` folder together with the apk.

| File | What it is |
|---|---|
| `listing.md` | App name, short and full description, in Greek and English |
| `icon-512.png` | The store icon |
| `feature-graphic-el.png`, `feature-graphic-en.png` | The 1024×500 feature graphic, rendered from `feature-graphic.html` |
| `screenshots/el`, `screenshots/en` | Screenshots for phones and for 7 and 10 inch tablets |
| `privacy.html` | The privacy policy, in Greek and English |

## Already checked

- The app targets Android 16, API level 36, as Google Play requires for new apps since 31 August 2026.
- It asks for no permissions, not even internet access, and has no ads, analytics or third-party services.
- It has no native libraries, so the 16 KB memory page requirement does not apply.
- No other app on Google Play uses the identifier `com.physketch.app`.
- It was tested on an Android 16 tablet emulator. It opens full screen, draws, runs the physics and saves a scene through the share menu.

## Steps

### 1. Developer account

Create the account at https://play.google.com/console, with a one-time fee of 25 US dollars and identity verification. There are two kinds.

- A **personal account** opens quickly. For accounts created after 13 November 2023, Google Play first requires a closed test with at least 12 testers who stay opted in for 14 days in a row.
- An **organisation account**, for example of a university or a lab, has no such requirement, but needs a D-U-N-S number for the organisation and takes longer to verify.

The developer name appears publicly under the app.

### 2. New app

In the Play Console, Create app, with:

- App name PhySketch Lab
- Default language Greek, el-GR
- App, not game
- Free. A free app cannot later become paid.

### 3. App content

Under Policy and programmes, App content:

- **Privacy policy.** Upload `privacy.html` next to the web app, to `httpdocs/physketch/privacy.html` on the sch.gr server with permissions 644, and declare https://jslafas.sites.sch.gr/physketch/privacy.html.
- **App access.** All functionality is available without special access.
- **Ads.** No.
- **Content rating.** The IARC questionnaire, with the category Education or Reference and a no to every question about violence, fear, language, gambling, chat and purchases. The expected result is PEGI 3.
- **Target audience.** Ages 5 and under, 6 to 8, and 9 to 12. This places the app under the Google Play Families policy, which it already meets, since it collects no data and has no ads or chat.
- **Data safety.** The app collects and shares no user data. The questions on encryption and data deletion need no answer, since nothing is collected.
- **Government apps, financial features, health, news.** No to all.

### 4. Store listing

Texts and images from `listing.md`, category Education. A contact email is also needed, which is shown publicly.

### 5. Play App Signing

On the first upload Google Play offers to keep the app signing key itself, which is the recommended choice. Our own key, in the `keystore` folder, becomes the upload key. If it is lost, Google can replace it, which is not possible for an app signing key.

One consequence needs care. The app from Google Play is signed by Google, while an apk shared directly carries our signature. On a device that already has the apk, the Play version does not install over it. The old app is removed first, after saving any scenes that matter to a file.

### 6. Closed test

For a personal account, under Testing, Closed testing:

1. Create a release, upload `PhySketch-Lab-0.2-alpha.aab`, and write release notes in Greek and English.
2. Add a list of at least 12 Google accounts, for example colleagues or students.
3. Each tester opens the opt-in link, becomes a tester and installs the app from Google Play. They must stay opted in for 14 days in a row. If one leaves, their days start again.
4. After the 14 days, apply for production access from the Dashboard and answer a few questions about the test. The answer usually comes within 7 days.

With an organisation account this step can be skipped, although a short internal test is always useful.

### 7. Publishing

Under Production, create a release with the same `.aab`, choose the countries and send it for review. Review of an app for children usually takes a few days.

## Updates

Before each new release on Google Play:

1. Raise `androidVersionCode` in `platforms/version.json` by one. Google Play rejects a bundle with a number it has already received.
2. If the app version changes, change `APP_VERSION` in `js/app.js`.
3. In the `android` folder, run `npm run build`.
4. Upload the new `.aab` in the Play Console, with release notes.

If the look of the app changes, make the screenshots again, so that they show what users will see.
