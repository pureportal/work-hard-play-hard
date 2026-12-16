import { copyFile, cp, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const manifestPath = fileURLToPath(
  new URL("../src-tauri/gen/android/app/src/main/AndroidManifest.xml", import.meta.url),
);
const iconSourcePath = fileURLToPath(new URL("../src-tauri/icons/android", import.meta.url));
const resourcePath = fileURLToPath(new URL("../src-tauri/gen/android/app/src/main/res", import.meta.url));
const internetPermission = '<uses-permission android:name="android.permission.INTERNET" />';
const requiredPermissions = [
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
  '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
];
const gradlePath = fileURLToPath(new URL("../src-tauri/gen/android/build.gradle.kts", import.meta.url));
const kitRepository = `        maven {
            url = uri("https://maven.pkg.github.com/pureportal/pureportal-kit")
            credentials {
                username = System.getenv("GITHUB_ACTOR") ?: providers.gradleProperty("gpr.user").orNull
                password = System.getenv("GITHUB_TOKEN") ?: providers.gradleProperty("gpr.key").orNull
            }
        }`;
const appGradlePath = fileURLToPath(new URL("../src-tauri/gen/android/app/build.gradle.kts", import.meta.url));
const noticesBuild = await readFile(
  new URL("../src-tauri/android/third-party-notices.gradle.kts", import.meta.url),
  "utf8",
);
const noticesTask = 'tasks.register<PrepareThirdPartyNotices>("prepareThirdPartyNotices")';
const licenseReportClasspath = 'classpath("com.github.jk1:gradle-license-report:3.1.6")';
const manifest = await readFile(manifestPath, "utf8");

if (!manifest.includes(internetPermission)) {
  throw new Error("Generated Android manifest does not contain the expected INTERNET permission.");
}

const missingPermissions = requiredPermissions.filter((permission) => !manifest.includes(permission));
let configuredManifest = manifest.replace(
  /\s*<uses-feature android:name="android\.software\.leanback" android:required="false" \/>/,
  "",
).replace(
  /\s*<category android:name="android\.intent\.category\.LEANBACK_LAUNCHER" \/>/,
  "",
);
if (missingPermissions.length > 0) {
  configuredManifest = configuredManifest.replace(
    internetPermission,
    [internetPermission, ...missingPermissions].join("\n    "),
  );
}
if (!configuredManifest.includes('android:roundIcon="@mipmap/ic_launcher_round"')) {
  configuredManifest = configuredManifest.replace(
    'android:icon="@mipmap/ic_launcher"',
    'android:icon="@mipmap/ic_launcher"\n        android:roundIcon="@mipmap/ic_launcher_round"',
  );
}
if (configuredManifest.includes("leanback")) {
  throw new Error("Generated Android manifest still declares Android TV support.");
}
await writeFile(manifestPath, configuredManifest);
const gradle = (await readFile(gradlePath, "utf8")).replace(/\r\n/g, "\n");
const configuredGradle = gradle
  .replace(
    /(allprojects \{\n\s*repositories \{\n\s*google\(\)\n\s*mavenCentral\(\)\n)(?!\s*maven \{)/,
    `$1${kitRepository}\n`,
  )
  .replace(
    /(classpath\("org\.jetbrains\.kotlin:kotlin-gradle-plugin:[^"]+"\))(?![\s\S]*gradle-license-report)/,
    `$1\n        ${licenseReportClasspath}`,
  )
  .replace(
    /(buildscript \{\s*repositories \{\s*google\(\)\s*mavenCentral\(\))(?![\s\S]*includeGroup\("com\.github\.jk1"\))/,
    '$1\n        gradlePluginPortal { content { includeGroup("com.github.jk1") } }',
  );
if (!configuredGradle.includes("pureportal/pureportal-kit")) {
  throw new Error("Generated Android Gradle build does not have the expected allprojects repositories.");
}
if (!configuredGradle.includes(licenseReportClasspath)) {
  throw new Error("Generated Android Gradle build does not have the expected buildscript dependencies.");
}
await writeFile(gradlePath, configuredGradle);
const appGradle = await readFile(appGradlePath, "utf8");
if (!appGradle.includes(noticesTask)) {
  await writeFile(appGradlePath, `${appGradle.trimEnd()}\n\n${noticesBuild}`);
}
await cp(iconSourcePath, resourcePath, { recursive: true, force: true });
for (const source of ["MainActivity.kt", "SecureStorePlugin.kt"]) {
  await copyFile(
    new URL(`../src-tauri/android/${source}`, import.meta.url),
    new URL(`../src-tauri/gen/android/app/src/main/java/io/pureportal/northstar/${source}`, import.meta.url),
  );
}
