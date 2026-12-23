const {getDefaultConfig} = require("expo/metro-config");
const path = require("node:path");

const config = getDefaultConfig(__dirname);
// The app shares calculations with the website. src/shared.test.ts keeps website-only code out.
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, "../src/lib")];
module.exports = config;
