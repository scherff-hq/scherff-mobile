# Push notifications with your own Firebase project

Push to the phone goes through Firebase Cloud Messaging. Each person uses their own Firebase project, so only you see your notification traffic.

1. Create a project in the Firebase console (https://console.firebase.google.com). Google Analytics is not needed.
2. Add an Android app with the package name `com.scherffhq.mobile`. If you also build the preview variant, add `com.scherffhq.mobile.preview` as a second app in the same project.
3. Download `google-services.json` and put it at `android/app/google-services.json`. The file is ignored by git; do not commit it.
4. In Project settings, Service accounts, create a new private key. This JSON file is for the hub, never for the app.
5. Give the key to the hub: set `fcmServiceAccountFile` in the hub's `hub.json`, or for the Docker stack `SCHERFF_FCM_SERVICE_ACCOUNT_FILE` (see the hub's `docs/install/hub-docker.md`, Push notifications). The service account must belong to the same project as the `google-services.json` in your APK.
6. Build the APK ([android-build.md](android-build.md)), install it, pair it, and turn notifications on in the hub's Control panel.

The build stops with "Missing android/app/google-services.json" when the file is absent. Builds of the `e2e` variant do not need it. If the hub has no service account file, the app works as usual and the hub sends no push.
