#import <Foundation/Foundation.h>

// See VoidGuard.m for the full rationale. This class installs, via `+load`, a
// process-wide guard around -[NSInvocation invokeWithTarget:].
@interface IBVoidGuard : NSObject
@end

// TEMPORARY boot diagnostics (see VoidGuard.m). Appends a timestamped line to a
// local, network-free checkpoint file so we can tell how far native boot got
// even when the process hangs before JS (or any XPC/network call) can run.
// Uses only POSIX file I/O — safe to call from anywhere, including `+load`,
// before `main()`. Never throws.
FOUNDATION_EXPORT void IBBootCheckpoint(NSString * _Nonnull stage);
