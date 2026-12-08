// Changed by UnifyApps (see FORK.md): a test that connectDevice's locators scroll for the device's platform.
import { test, expect } from '@playwright/test';
import type { AppInfo, DeviceInfo, MobilewrightDriver, Orientation, Platform, SwipeOptions, ViewNode } from '@mobilewright/protocol';
import { connectDevice, terminateAppIfRunning } from './launchers.js';

function createDeviceWhoseTerminateFails(message: string) {
  return {
    terminateApp: async () => {
      throw new Error(message);
    },
  };
}

test.describe('terminateAppIfRunning', () => {
  test('ignores a physical iOS device reporting the app is not running', async () => {
    const device = createDeviceWhoseTerminateFails('process of com.example not found');
    await expect(terminateAppIfRunning(device, 'com.example')).resolves.toBeUndefined();
  });

  test('rethrows when the app is not installed', async () => {
    const device = createDeviceWhoseTerminateFails('com.example not installed');
    await expect(terminateAppIfRunning(device, 'com.example')).rejects.toThrow('com.example not installed');
  });

  test('rethrows connection failures', async () => {
    const device = createDeviceWhoseTerminateFails('WebSocket is not connected');
    await expect(terminateAppIfRunning(device, 'com.example')).rejects.toThrow('WebSocket is not connected');
  });
});

test.describe('connectDevice', () => {
  // a 390×844 phone whose page moves under the first drag, then holds still under a drag at the
  // screen's centre, as when it lands on a block that keeps the gesture
  function phoneWithStuckDrag(platform: Platform): { driver: MobilewrightDriver; swipes: Array<SwipeOptions | undefined> } {
    const swipes: Array<SwipeOptions | undefined> = [];
    const elementYs = [2000, 1700, 1700, 400];
    const tree = (): ViewNode[] => {
      const y = elementYs[Math.min(swipes.length, elementYs.length - 1)];
      return [{ type: 'Button', label: 'Far', isVisible: true, isEnabled: true, bounds: { x: 0, y, width: 390, height: 44 }, children: [] }];
    };
    const driver: MobilewrightDriver = {
      connect: async () => ({ deviceId: 'device1', platform }),
      disconnect: async () => {},
      getViewHierarchy: async () => tree(),
      tap: async () => {},
      doubleTap: async () => {},
      longPress: async () => {},
      typeText: async () => {},
      pressKeys: async () => {},
      fill: async () => {},
      swipe: async (_direction, options) => {
        swipes.push(options);
      },
      gesture: async () => {},
      pressButton: async () => {},
      isKeyboardVisible: async () => false,
      hideKeyboard: async () => {},
      screenshot: async () => Buffer.from(''),
      getScreenSize: async () => ({ width: 390, height: 844, scale: 3 }),
      getOrientation: async () => 'portrait' as Orientation,
      setOrientation: async () => {},
      setGeolocation: async () => {},
      setFoldState: async () => {},
      launchApp: async () => {},
      terminateApp: async () => {},
      clearAppData: async () => {},
      listApps: async () => [] as AppInfo[],
      getForegroundApp: async () => ({ bundleId: 'com.test' }),
      installApp: async () => {},
      uninstallApp: async () => {},
      listDevices: async () => [] as DeviceInfo[],
      openUrl: async () => {},
      startRecording: async () => {},
      stopRecording: async () => ({}),
      allocate: async () => ({ deviceId: 'device1', platform }),
      release: async () => {},
    };
    return { driver, swipes };
  }

  test('gives its screen\'s locators the device\'s platform, which scrolling on Android needs', async () => {
    const { driver, swipes } = phoneWithStuckDrag('android');
    const device = await connectDevice({ platform: 'android', deviceId: 'emulator-5554', driver });

    await device.screen.getByLabel('Far').scrollIntoViewIfNeeded();

    // the drag that moved nothing is tried again clear of Android's back-gesture edge
    expect(swipes.map((options) => options?.startX)).toEqual([195, 195, Math.round(390 * 0.88)]);
  });
});
