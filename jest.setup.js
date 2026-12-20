jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default)
jest.mock('react-native-webview', () => ({ WebView: () => null }))
jest.mock('react-native-audio-recorder-player', () => ({
  __esModule: true,
  default: { startRecorder: jest.fn(), stopRecorder: jest.fn() },
  AudioEncoderAndroidType: { AAC: 3 },
  AudioSourceAndroidType: { MIC: 1 },
  OutputFormatAndroidType: { MPEG_4: 2 },
}))
