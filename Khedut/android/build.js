// Builds Khedut.apk without Android Studio. Needs a Java JDK (17 or later); downloads the other tools once.
// Usage: npm run apk              the app asks for the link the first time it opens
//        npm run apk -- https://…  the app opens this permanent address by itself
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, globSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = 1; // raise this by 1 for every APK you share, or phones refuse the update
const link = process.argv[2] ?? "";
if (link && !/^https:\/\/[^\s/"'<>&]+\/?$/.test(link)) throw new Error("The address must look like https://name.example.com");

const here = dirname(fileURLToPath(import.meta.url));
const tools = join(here, "tools");
const out = join(here, "out");
const google = "https://dl.google.com/dl/android/maven2/com/android/tools";
const FILES = {
  "aapt2.jar": `${google}/build/aapt2/9.5.3-16666295/aapt2-9.5.3-16666295-${{ win32: "windows", darwin: "osx" }[process.platform] ?? "linux"}.jar`,
  "r8.jar": `${google}/r8/9.6.3/r8-9.6.3.jar`,
  "apksig.jar": `${google}/build/apksig/9.5.3/apksig-9.5.3.jar`,
  "android.jar": "https://repo1.maven.org/maven2/org/robolectric/android-all/14-robolectric-10818077/android-all-14-robolectric-10818077.jar",
};

const jdk = [process.env.JAVA_HOME, ...globSync("C:/Program Files/{Android/openjdk,Java,Eclipse Adoptium,Microsoft}/jdk*")].find((p) => p && existsSync(join(p, "bin")));
const java = (name) => (jdk ? join(jdk, "bin", name) : name);
const run = (cmd, args, cwd = out) => execFileSync(cmd, args, { cwd, stdio: ["ignore", "inherit", "inherit"] });

mkdirSync(tools, { recursive: true });
await Promise.all(Object.entries(FILES).map(async ([name, url]) => {
  const file = join(tools, name);
  if (existsSync(file)) return;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  writeFileSync(`${file}.part`, Buffer.from(await res.arrayBuffer()));
  renameSync(`${file}.part`, file);
}));
const aapt2 = join(tools, process.platform === "win32" ? "aapt2.exe" : "aapt2");
if (!existsSync(aapt2)) run(java("jar"), ["xf", "aapt2.jar"], tools);

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "classes"), { recursive: true });
mkdirSync(join(out, "link", "values"), { recursive: true });
writeFileSync(join(out, "link", "values", "link.xml"), `<resources><string name="default_link" translatable="false">${link}</string></resources>`);

const androidJar = join(tools, "android.jar");
run(aapt2, ["compile", "--dir", join(here, "res"), "-o", "res.zip"]);
run(aapt2, ["compile", "--dir", "link", "-o", "link.zip"]);
run(aapt2, ["link", "-o", "app.apk", "-I", androidJar, "--manifest", join(here, "AndroidManifest.xml"), "--java", "gen",
  "--min-sdk-version", "26", "--target-sdk-version", "34", "--version-code", String(VERSION), "--version-name", `1.${VERSION - 1}`, "res.zip", "link.zip"]);
run(java("javac"), ["-nowarn", "-Xlint:-options", "-encoding", "UTF-8", "--release", "8", "-classpath", androidJar, "-d", "classes",
  ...globSync("src/**/*.java", { cwd: here }).map((f) => join(here, f)), ...globSync("gen/**/*.java", { cwd: out })]);
run(java("java"), ["-cp", join(tools, "r8.jar"), "com.android.tools.r8.D8", "--release", "--min-api", "26", "--lib", androidJar, ...(jdk ? ["--lib", jdk] : []), "--output", ".",
  ...globSync("classes/**/*.class", { cwd: out })]);
run(java("jar"), ["uf", "app.apk", "classes.dex"]);

// The same signing key must be used for every update, so it is made once and kept.
const keystore = join(here, "signing.p12");
const passwordFile = join(here, "signing-password.txt");
if (!existsSync(keystore)) {
  writeFileSync(passwordFile, randomBytes(18).toString("hex"));
  run(java("keytool"), ["-genkeypair", "-keystore", keystore, "-storetype", "PKCS12", "-alias", "khedut", "-keyalg", "RSA", "-keysize", "3072",
    "-validity", "10000", "-dname", "CN=Khedut", "-storepass:file", passwordFile, "-keypass:file", passwordFile]);
}
run(java("java"), ["-cp", join(tools, "apksig.jar"), join(here, "Sign.java"), keystore, readFileSync(passwordFile, "utf8").trim(), "app.apk", join(here, "Khedut.apk")]);
console.log(`Ready: ${join(here, "Khedut.apk")}`);
