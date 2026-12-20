// Apply store-required native settings after `npx cap add` / `npx cap sync`.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "web");

function patch(file, edit) {
  if (!fs.existsSync(file)) {
    console.log("skip missing", file);
    return;
  }
  const before = fs.readFileSync(file, "utf8");
  const after = edit(before);
  if (after !== before) {
    fs.writeFileSync(file, after);
    console.log("patched", path.relative(web, file));
  } else {
    console.log("ok", path.relative(web, file));
  }
}

const PHOTO = "Sympathie uses photos you choose so you can build a deck for the game.";
const CAMERA = "Sympathie can take a photo so you can add it to a deck.";

patch(path.join(web, "ios/App/App/Info.plist"), (xml) => {
  let next = xml;
  const entries = [
    ["NSPhotoLibraryUsageDescription", PHOTO],
    ["NSCameraUsageDescription", CAMERA],
  ];
  for (const [key, value] of entries) {
    if (next.includes(`<key>${key}</key>`)) continue;
    next = next.replace(
      "</dict>\n</plist>",
      `\t<key>${key}</key>\n\t<string>${value}</string>\n</dict>\n</plist>`
    );
  }
  if (!next.includes("ITSAppUsesNonExemptEncryption")) {
    next = next.replace(
      "</dict>\n</plist>",
      "\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>\n</dict>\n</plist>"
    );
  }
  if (!next.includes("UIViewControllerBasedStatusBarAppearance")) {
    next = next.replace(
      "</dict>\n</plist>",
      "\t<key>UIViewControllerBasedStatusBarAppearance</key>\n\t<true/>\n</dict>\n</plist>"
    );
  }
  return next;
});

const privacyManifest = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>NSPrivacyTracking</key>
	<false/>
	<key>NSPrivacyTrackingDomains</key>
	<array/>
	<key>NSPrivacyCollectedDataTypes</key>
	<array>
		<dict>
			<key>NSPrivacyCollectedDataType</key>
			<string>NSPrivacyCollectedDataTypeEmailAddress</string>
			<key>NSPrivacyCollectedDataTypeLinked</key>
			<true/>
			<key>NSPrivacyCollectedDataTypeTracking</key>
			<false/>
			<key>NSPrivacyCollectedDataTypePurposes</key>
			<array>
				<string>NSPrivacyCollectedDataTypePurposeAppFunctionality</string>
			</array>
		</dict>
		<dict>
			<key>NSPrivacyCollectedDataType</key>
			<string>NSPrivacyCollectedDataTypePhotosorVideos</string>
			<key>NSPrivacyCollectedDataTypeLinked</key>
			<true/>
			<key>NSPrivacyCollectedDataTypeTracking</key>
			<false/>
			<key>NSPrivacyCollectedDataTypePurposes</key>
			<array>
				<string>NSPrivacyCollectedDataTypePurposeAppFunctionality</string>
			</array>
		</dict>
		<dict>
			<key>NSPrivacyCollectedDataType</key>
			<string>NSPrivacyCollectedDataTypeOtherUserContent</string>
			<key>NSPrivacyCollectedDataTypeLinked</key>
			<false/>
			<key>NSPrivacyCollectedDataTypeTracking</key>
			<false/>
			<key>NSPrivacyCollectedDataTypePurposes</key>
			<array>
				<string>NSPrivacyCollectedDataTypePurposeAppFunctionality</string>
			</array>
		</dict>
	</array>
	<key>NSPrivacyAccessedAPITypes</key>
	<array>
		<dict>
			<key>NSPrivacyAccessedAPIType</key>
			<string>NSPrivacyAccessedAPICategoryUserDefaults</string>
			<key>NSPrivacyAccessedAPITypeReasons</key>
			<array>
				<string>CA92.1</string>
			</array>
		</dict>
	</array>
</dict>
</plist>
`;

const privacyPath = path.join(web, "ios/App/App/PrivacyInfo.xcprivacy");
if (fs.existsSync(path.dirname(privacyPath))) {
  fs.writeFileSync(privacyPath, privacyManifest);
  console.log("wrote ios/App/App/PrivacyInfo.xcprivacy");
}

patch(path.join(web, "android/app/src/main/AndroidManifest.xml"), (xml) => {
  let next = xml;
  const perms = [
    "android.permission.INTERNET",
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.READ_MEDIA_IMAGES",
    "android.permission.READ_EXTERNAL_STORAGE",
  ];
  for (const perm of perms) {
    if (next.includes(perm)) continue;
    const extra =
      perm === "android.permission.READ_EXTERNAL_STORAGE"
        ? ` android:maxSdkVersion="32"`
        : "";
    next = next.replace(
      "<application",
      `<uses-permission android:name="${perm}"${extra} />\n    <application`
    );
  }
  if (!next.includes("android.permission.CAMERA")) {
    next = next.replace(
      "<application",
      `<uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    <application`
    );
  }
  if (!next.includes("android:usesCleartextTraffic")) {
    next = next.replace(
      "<application",
      `<application\n        android:usesCleartextTraffic="false"`
    );
  }
  next = next.replace('android:allowBackup="true"', 'android:allowBackup="false"');
  return next;
});

patch(path.join(web, "android/app/src/main/res/values/strings.xml"), (xml) => {
  if (xml.includes("photo_library_usage")) return xml;
  return xml.replace(
    "</resources>",
    `    <string name="photo_library_usage">${PHOTO}</string>\n</resources>`
  );
});

patch(path.join(web, "android/app/src/main/res/values/ic_launcher_background.xml"), (xml) =>
  xml.replace("#FFFFFF", "#ECE3D0")
);

patch(path.join(web, "ios/App/App.xcodeproj/project.pbxproj"), (text) => {
  if (text.includes("PrivacyInfo.xcprivacy")) return text;
  return text
    .replace(
      "/* Begin PBXBuildFile section */",
      "/* Begin PBXBuildFile section */\n\t\tA11B00011FED79650016851F /* PrivacyInfo.xcprivacy in Resources */ = {isa = PBXBuildFile; fileRef = A11B00021FED79650016851F /* PrivacyInfo.xcprivacy */; };"
    )
    .replace(
      "/* Begin PBXFileReference section */",
      "/* Begin PBXFileReference section */\n\t\tA11B00021FED79650016851F /* PrivacyInfo.xcprivacy */ = {isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = \"<group>\"; };"
    )
    .replace(
      "\t\t\t\t504EC3131FED79650016851F /* Info.plist */,",
      "\t\t\t\t504EC3131FED79650016851F /* Info.plist */,\n\t\t\t\tA11B00021FED79650016851F /* PrivacyInfo.xcprivacy */,"
    )
    .replace(
      "\t\t\t\t2FAD9763203C412B000D30F8 /* config.xml in Resources */,",
      "\t\t\t\t2FAD9763203C412B000D30F8 /* config.xml in Resources */,\n\t\t\t\tA11B00011FED79650016851F /* PrivacyInfo.xcprivacy in Resources */,"
    );
});
