const { withAppDelegate, withInfoPlist } = require('expo/config-plugins');

// Use Expo's scene delegate so lifecycle, initial URLs and subscriber events
// keep working when UIKit creates the window (required by iOS 27).
module.exports = function withSceneLifecycle(config) {
  config = withInfoPlist(config, (config) => {
    config.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [{
          UISceneConfigurationName: 'Default Configuration',
          UISceneDelegateClassName: 'EXExpoAppSceneDelegate',
        }],
      },
    };
    return config;
  });
  return withAppDelegate(config, (config) => {
    if (config.modResults.language !== 'swift') {
      throw new Error('withSceneLifecycle requires a Swift AppDelegate');
    }
    let source = config.modResults.contents;
    if (!source.includes('ExpoReactNativeFactoryProvider')) {
      const declaration = 'class AppDelegate: ExpoAppDelegate {';
      if (!source.includes(declaration)) {
        throw new Error('AppDelegate template changed; review scene lifecycle migration');
      }
      source = source.replace(declaration,
        'class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {');
    }
    const legacyStartup = /#if os\(iOS\) \|\| os\(tvOS\)\s+window = UIWindow\(frame: UIScreen\.main\.bounds\)[\s\S]*?#endif/;
    source = source.replace(legacyStartup,
      '// ExpoAppSceneDelegate creates the window and starts React Native.');
    if (source.includes('factory.startReactNative(') || source.includes('UIScreen.main.bounds')) {
      throw new Error('Legacy window startup remains; refusing to generate an unsafe AppDelegate');
    }
    config.modResults.contents = source;
    return config;
  });
};
