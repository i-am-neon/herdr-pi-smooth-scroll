// For the offline lab only. Exercise macOS hit testing before Herdr or Pi
// has had a chance to turn a precise wheel delta into terminal rows.
#import <AppKit/AppKit.h>
#import <CoreGraphics/CoreGraphics.h>
#import <unistd.h>

static BOOL frontmost(pid_t pid, CGWindowID window, CGPoint point) {
    NSPoint screen = NSMakePoint(point.x, NSScreen.screens.firstObject.frame.size.height - point.y);
    return NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier == pid &&
        [NSWindow windowNumberAtPoint:screen belowWindowWithWindowNumber:0] == window;
}

static CGPoint cursor(void) {
    CGEventRef event = CGEventCreate(NULL);
    CGPoint point = CGEventGetLocation(event);
    CFRelease(event);
    return point;
}

int main(int argc, char **argv) {
    @autoreleasepool {
        if (argc < 5 || !CGPreflightPostEventAccess()) {
            fprintf(stderr, "Pointer tests need macOS Accessibility access for the test runner.\n");
            return 1;
        }
        [NSApplication sharedApplication];
        pid_t pid = atoi(argv[1]);
        NSArray *windows = CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly, kCGNullWindowID));
        for (NSDictionary *info in windows) {
            if ([info[(__bridge NSString *)kCGWindowOwnerPID] intValue] != pid ||
                [info[(__bridge NSString *)kCGWindowLayer] intValue] != 0) continue;
            CGRect frame;
            if (!CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)info[(__bridge NSString *)kCGWindowBounds], &frame)) continue;
            CGWindowID window = [info[(__bridge NSString *)kCGWindowNumber] unsignedIntValue];
            CGPoint point = CGPointMake(frame.origin.x + atoi(argv[2]), frame.origin.y + atoi(argv[3]));
            if (!CGRectContainsPoint(frame, point)) break;
            CGPoint saved = cursor();
            for (int i = 4; i < argc; i++) {
                if (!frontmost(pid, window, point)) {
                    fprintf(stderr, "The fixture must be frontmost and uncovered.\n");
                    return 1;
                }
                if (!strcmp(argv[i], "click")) {
                    CGEventRef down = CGEventCreateMouseEvent(NULL, kCGEventLeftMouseDown, point, kCGMouseButtonLeft);
                    CGEventRef up = CGEventCreateMouseEvent(NULL, kCGEventLeftMouseUp, point, kCGMouseButtonLeft);
                    CGEventPost(kCGHIDEventTap, down);
                    CGEventPost(kCGHIDEventTap, up);
                    CFRelease(down);
                    CFRelease(up);
                } else {
                    CGEventRef event = CGEventCreateScrollWheelEvent(NULL, kCGScrollEventUnitPixel, 1, atoi(argv[i]));
                    CGEventSetLocation(event, point);
                    CGEventPost(kCGHIDEventTap, event);
                    CFRelease(event);
                }
                usleep(10000);
            }
            usleep(40000);
            if (CGPointEqualToPoint(cursor(), point)) CGWarpMouseCursorPosition(saved);
            return 0;
        }
        fprintf(stderr, "No fixture window at the test position.\n");
        return 1;
    }
}
