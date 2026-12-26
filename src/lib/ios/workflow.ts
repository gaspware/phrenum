/**
 * The workflow the user adds to their repository; Lungful's GitHub App may not write workflow files.
 * The job that runs the repository's code never sees the Apple key: a second machine signs and
 * uploads what it built. `§{` stands for `${`.
 */
export const WORKFLOW_PATH = ".github/workflows/plenum-ios.yml";

export const WORKFLOW = String.raw`# iPhone builds started from Lungful.
# TestFlight needs these repository secrets: APPLE_TEAM_ID, ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8.
name: Lungful iOS
on:
  push:
    branches: ["plenum-ios/**"]
permissions:
  contents: read
env:
  APP_DIR: "."   # The app's folder.
  SCHEME: ""     # Left empty, the scheme is found.
jobs:
  build:
    runs-on: macos-26
    timeout-minutes: 60
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - name: Build
        env:
          MODE: §{{ startsWith(github.ref_name, 'plenum-ios/testflight/') && 'testflight' || 'simulator' }}
          NUMBER: §{{ github.run_number }}
        run: |
          cd "$APP_DIR"
          if [ -f package.json ]; then
            corepack enable
            if [ -f pnpm-lock.yaml ]; then pnpm install --frozen-lockfile
            elif [ -f yarn.lock ]; then yarn install
            elif [ -f package-lock.json ]; then npm ci
            else npm install; fi
            if grep -q '"expo"' package.json && [ ! -d ios ]; then CI=1 npx expo prebuild --platform ios; fi
            if grep -q '"@capacitor/ios"' package.json; then npm run build --if-present; npx cap sync ios; fi
          fi
          for dir in . ios ios/App; do if [ -f "$dir/Podfile" ]; then (cd "$dir" && pod install); fi; done
          first() { { find . ios ios/App -maxdepth 1 -name "$1" 2>/dev/null || true; } | head -1; }
          workspace=$(first '*.xcworkspace'); project=$(first '*.xcodeproj')
          if [ -n "$workspace" ]; then target=(-workspace "$workspace"); else target=(-project "$project"); fi
          name=$(basename "§{workspace:-$project}"); name=§{name%.*}
          scheme=§{SCHEME:-$(xcodebuild "§{target[@]}" -list -json | jq -r --arg n "$name" '(.workspace // .project).schemes | (map(select(. == $n)) + map(select(startswith("Pods") | not)))[0]')}
          args=("§{target[@]}" -scheme "$scheme" -configuration Release CODE_SIGNING_ALLOWED=NO CURRENT_PROJECT_VERSION="$NUMBER")
          out="$RUNNER_TEMP/out"; mkdir -p "$out"
          if [ "$MODE" = simulator ]; then
            xcodebuild "§{args[@]}" -destination 'generic/platform=iOS Simulator' -derivedDataPath "$RUNNER_TEMP/derived" build
            tar -C "$RUNNER_TEMP/derived/Build/Products/Release-iphonesimulator" -czf "$out/simulator-app.tar.gz" .
          else
            archive="$RUNNER_TEMP/app.xcarchive"
            xcodebuild "§{args[@]}" -destination 'generic/platform=iOS' -archivePath "$archive" archive
            # Signing for the store copies the entitlements from the app, so put them on it first.
            entitlements=$(xcodebuild "§{target[@]}" -scheme "$scheme" -configuration Release -sdk iphoneos -showBuildSettings -json | jq -r 'map(.buildSettings | select(.WRAPPER_EXTENSION == "app" and (.CODE_SIGN_ENTITLEMENTS // "") != ""))[0] | if . then .SRCROOT + "/" + .CODE_SIGN_ENTITLEMENTS else "" end')
            if [ -n "$entitlements" ]; then codesign --force --sign - --entitlements "$entitlements" "$archive"/Products/Applications/*.app; fi
            tar -C "$RUNNER_TEMP" -czf "$out/app.xcarchive.tar.gz" app.xcarchive
          fi
      - uses: actions/upload-artifact@v7
        with:
          name: ios-build
          path: §{{ runner.temp }}/out
          retention-days: 7
  testflight:
    if: startsWith(github.ref_name, 'plenum-ios/testflight/')
    needs: build
    runs-on: macos-26
    timeout-minutes: 30
    steps:
      - uses: actions/download-artifact@v8
        with:
          name: ios-build
      - name: Sign and upload
        env:
          APPLE_TEAM_ID: §{{ secrets.APPLE_TEAM_ID }}
          ASC_KEY_ID: §{{ secrets.ASC_KEY_ID }}
          ASC_ISSUER_ID: §{{ secrets.ASC_ISSUER_ID }}
          ASC_KEY_P8: §{{ secrets.ASC_KEY_P8 }}
        run: |
          if [ -z "$APPLE_TEAM_ID" ] || [ -z "$ASC_KEY_ID" ] || [ -z "$ASC_ISSUER_ID" ] || [ -z "$ASC_KEY_P8" ]; then
            echo "::error::Add the four Apple secrets to the repository first."; exit 1
          fi
          tar -xzf app.xcarchive.tar.gz
          printf '%s' "$ASC_KEY_P8" > "$RUNNER_TEMP/key.p8"
          plutil -create xml1 export.plist
          plutil -insert method -string app-store-connect export.plist
          plutil -insert destination -string upload export.plist
          plutil -insert signingStyle -string automatic export.plist
          plutil -insert teamID -string "$APPLE_TEAM_ID" export.plist
          xcodebuild -exportArchive -archivePath app.xcarchive -exportOptionsPlist export.plist -exportPath export \
            -allowProvisioningUpdates -authenticationKeyPath "$RUNNER_TEMP/key.p8" \
            -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID"
`.replaceAll("§{", "${");
