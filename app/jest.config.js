module.exports = {
  preset: 'react-native',
  setupFiles: ['<rootDir>/jest.setup.js'],
  // lucide-react-native's package "exports" points Jest at its ESM build, which
  // the react-native preset doesn't transform; use its CommonJS build instead.
  // marked only ships ESM and a UMD build; Jest takes the UMD one. yjs's lib0
  // wants isomorphic-webcrypto under React Native (the editor that uses yjs
  // runs in a browser or WebView, never in the app itself).
  moduleNameMapper: {
    '^lucide-react-native$': '<rootDir>/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js',
    '^marked$': '<rootDir>/node_modules/marked/lib/marked.umd.js',
    '^isomorphic-webcrypto/src/react-native$': '<rootDir>/jest.webcrypto.js',
    // Fonts imported for their URL (decks' themes).
    '\\.woff2\\?url$': '<rootDir>/jest.asset.js',
  },
};
