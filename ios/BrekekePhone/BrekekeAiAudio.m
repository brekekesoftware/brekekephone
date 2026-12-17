// BrekekeAiAudio: hears the call audio for the on-device AI (captions, call summary).
//
// WebRTC owns the call audio (a VoiceProcessingIO unit) and has no API to read it on iOS.
// We never change its audio path: fishhook rebinds AudioUnitRender inside WebRTC.framework,
// calls the real one, then copies the mic samples WebRTC just got (bus 1, "You"). On that same
// unit a render notify reads what is about to be played after WebRTC filled it (bus 0, "Them").
// The audio thread only copies into ring buffers; a background queue turns them into 16 kHz
// mono WAV clips, one per spoken phrase, and sends 'aiAudioClip' {who, path, at, ms} to JS.
// Nothing is sent anywhere; JS deletes each clip once the model has read it.

#import <AudioToolbox/AudioToolbox.h>
#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
#import <os/proc.h>
#import <stdatomic.h>

#include "fishhook.h"

#define kRingCap (48000 * 8) // 8 s at 48 kHz
static const double kOutRate = 16000;

typedef struct {
  int16_t buf[kRingCap];
  _Atomic uint64_t w;
  uint64_t r;
  _Atomic uint32_t bad; // last buffer shape we could not read (channels << 24 | bytes), for the log
  _Atomic uint32_t bpf; // channels << 8 | bytes per frame of the last buffer, for the log
} Ring;

static Ring gYou, gThem;
static _Atomic bool gActive = false;
static _Atomic double gRate = 48000;
static AudioUnit gUnit = NULL;
static dispatch_queue_t gQueue;
static OSStatus (*gOrigRender)(AudioUnit, AudioUnitRenderActionFlags *,
                               const AudioTimeStamp *, UInt32, UInt32,
                               AudioBufferList *);

// audio thread: copy only, never block. The mic comes as 16-bit integers; the playout
//   buffer turned out to be 32-bit floats (read as integers it was noise): both are taken.
static void ringPush(Ring *ring, const AudioBufferList *io, UInt32 frames) {
  if (!io || io->mNumberBuffers < 1 || !frames) {
    return;
  }
  const AudioBuffer b = io->mBuffers[0];
  const UInt32 bpf = b.mDataByteSize / frames;
  atomic_store(&ring->bpf, b.mNumberChannels << 8 | bpf);
  if (!b.mData || b.mNumberChannels != 1 || (bpf != 2 && bpf != 4)) {
    atomic_store(&ring->bad, (uint32_t)b.mNumberChannels << 24 | b.mDataByteSize);
    return;
  }
  uint64_t w = atomic_load_explicit(&ring->w, memory_order_relaxed);
  if (bpf == 2) {
    const int16_t *p = (const int16_t *)b.mData;
    for (UInt32 i = 0; i < frames; i++) {
      ring->buf[(w + i) % kRingCap] = p[i];
    }
  } else {
    const float *p = (const float *)b.mData;
    for (UInt32 i = 0; i < frames; i++) {
      float v = p[i] * 32767.0f;
      ring->buf[(w + i) % kRingCap] =
          (int16_t)(v > 32767.0f ? 32767.0f : v < -32768.0f ? -32768.0f : v);
    }
  }
  atomic_store_explicit(&ring->w, w + frames, memory_order_release);
}

static OSStatus playoutNotify(void *ref, AudioUnitRenderActionFlags *flags,
                              const AudioTimeStamp *ts, UInt32 bus,
                              UInt32 frames, AudioBufferList *io) {
  if (bus == 0 && (*flags & kAudioUnitRenderAction_PostRender) &&
      atomic_load(&gActive)) {
    ringPush(&gThem, io, frames);
  }
  return noErr;
}

static void watchUnit(AudioUnit u) {
  dispatch_async(gQueue, ^{
    if (u == gUnit) {
      return;
    }
    gUnit = u;
    AudioStreamBasicDescription f = {0};
    UInt32 size = sizeof(f);
    if (AudioUnitGetProperty(u, kAudioUnitProperty_StreamFormat,
                             kAudioUnitScope_Output, 1, &f, &size) == noErr &&
        f.mSampleRate > 0) {
      atomic_store(&gRate, f.mSampleRate);
    }
    OSStatus s = AudioUnitAddRenderNotify(u, playoutNotify, NULL);
    NSLog(@"BrekekeAiAudio: watching the call audio unit, rate %.0f, notify %d",
          f.mSampleRate, (int)s);
  });
}

static OSStatus hookRender(AudioUnit u, AudioUnitRenderActionFlags *flags,
                           const AudioTimeStamp *ts, UInt32 bus, UInt32 frames,
                           AudioBufferList *io) {
  OSStatus s = gOrigRender(u, flags, ts, bus, frames, io);
  if (bus == 1 && s == noErr) {
    if (u != gUnit) {
      watchUnit(u);
    }
    if (atomic_load(&gActive)) {
      ringPush(&gYou, io, frames);
    }
  }
  return s;
}

// one channel: 16 kHz samples cut into phrases by loudness
typedef struct {
  const char *who;
  NSMutableData *clip;
  double noiseFloor;
  int silentMs;
  int speechMs;
  double startMs;
  double heardMs;
  double peak;          // loudest 20 ms since the last log line
  double clipPeak;      // loudest 20 ms of the clip being cut
  int droppedMs;        // speech in clips dropped (under 0.4 s) since the last sent clip
  NSMutableData *first; // the first 10 s, kept once as first-<who>.wav to check what we hear
} Cutter;

@interface BrekekeAiAudio : RCTEventEmitter <RCTBridgeModule>
@end

@implementation BrekekeAiAudio {
  dispatch_source_t _timer;
  NSString *_dir;
  Cutter _you, _them;
  BOOL _listening;
  int _n;
  int _ticks;
}

RCT_EXPORT_MODULE(BrekekeAiAudio)

+ (BOOL)requiresMainQueueSetup {
  return NO;
}

+ (void)initialize {
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    gQueue = dispatch_queue_create("brekeke.ai.audio", DISPATCH_QUEUE_SERIAL);
    struct rebinding r = {"AudioUnitRender", (void *)hookRender,
                          (void **)&gOrigRender};
    int e = rebind_symbols(&r, 1);
    NSLog(@"BrekekeAiAudio: AudioUnitRender hook %d", e);
  });
}

- (NSArray<NSString *> *)supportedEvents {
  return @[ @"aiAudioClip" ];
}

- (void)startObserving {
  _listening = YES;
}

- (void)stopObserving {
  _listening = NO;
}

static void resetCutter(Cutter *c, const char *who) {
  c->who = who;
  c->clip = [NSMutableData data];
  c->noiseFloor = 300;
  c->silentMs = 0;
  c->speechMs = 0;
  c->startMs = 0;
  c->heardMs = 0;
  c->peak = 0;
  c->clipPeak = 0;
  c->droppedMs = 0;
  c->first = [NSMutableData data];
}

// dir: where the clips go. Starts hearing the call audio until stop()
RCT_EXPORT_METHOD(start : (NSString *)dir) {
  dispatch_async(gQueue, ^{
    [[NSFileManager defaultManager] createDirectoryAtPath:dir
                              withIntermediateDirectories:YES
                                               attributes:nil
                                                    error:nil];
    self->_dir = dir;
    self->_n = 0;
    resetCutter(&self->_you, "you");
    resetCutter(&self->_them, "them");
    gYou.r = atomic_load(&gYou.w);
    gThem.r = atomic_load(&gThem.w);
    atomic_store(&gActive, true);
    if (!self->_timer) {
      self->_timer =
          dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, gQueue);
      dispatch_source_set_timer(self->_timer, DISPATCH_TIME_NOW,
                                200 * NSEC_PER_MSEC, 20 * NSEC_PER_MSEC);
      dispatch_source_set_event_handler(self->_timer, ^{
        [self drain];
      });
      dispatch_resume(self->_timer);
    }
  });
}

// MB the app may still use before iOS stops it (for the log: the app vanished after calls with no report)
RCT_EXPORT_METHOD(memoryLeft : (RCTPromiseResolveBlock)resolve rejecter : (RCTPromiseRejectBlock)reject) {
  size_t mb = os_proc_available_memory() / 1048576;
  // JS console.log does not reach the device log in this build: log it here
  NSLog(@"BrekekeAiAudio: memory left %zu MB", mb);
  resolve(@(mb));
}

// stops hearing; the phrase being spoken is sent as a last clip
RCT_EXPORT_METHOD(stop) {
  dispatch_async(gQueue, ^{
    if (!atomic_load(&gActive)) {
      return;
    }
    [self drain];
    atomic_store(&gActive, false);
    [self flush:&self->_you force:YES];
    [self flush:&self->_them force:YES];
    if (self->_timer) {
      dispatch_source_cancel(self->_timer);
      self->_timer = nil;
    }
  });
}

- (void)drain {
  if (!atomic_load(&gActive)) {
    return;
  }
  double rate = atomic_load(&gRate);
  int step = MAX(1, (int)lround(rate / kOutRate));
  [self take:&gYou into:&_you step:step];
  [self take:&gThem into:&_them step:step];
  if (++_ticks % 25 == 0) {
    NSLog(@"BrekekeAiAudio: heard you %.0f ms peak %.0f floor %.0f, them %.0f ms peak %.0f floor %.0f, rate %.0f, bad %x/%x, shape %x/%x, memory left %zu MB",
          _you.heardMs, _you.peak, _you.noiseFloor, _them.heardMs, _them.peak,
          _them.noiseFloor, rate, atomic_load(&gYou.bad), atomic_load(&gThem.bad),
          atomic_load(&gYou.bpf), atomic_load(&gThem.bpf),
          os_proc_available_memory() / 1048576);
    _you.peak = 0;
    _them.peak = 0;
  }
}

// ring (device rate) -> 16 kHz by averaging `step` samples, in 20 ms frames
- (void)take:(Ring *)ring into:(Cutter *)c step:(int)step {
  uint64_t w = atomic_load_explicit(&ring->w, memory_order_acquire);
  if (w - ring->r > kRingCap) {
    ring->r = w - kRingCap;
  }
  enum { frame = 320 }; // 20 ms at 16 kHz
  int16_t out[frame];
  while (w - ring->r >= (uint64_t)(frame * step)) {
    double sum2 = 0;
    for (int i = 0; i < frame; i++) {
      int acc = 0;
      for (int k = 0; k < step; k++) {
        acc += ring->buf[(ring->r + i * step + k) % kRingCap];
      }
      out[i] = (int16_t)(acc / step);
      sum2 += (double)out[i] * out[i];
    }
    ring->r += frame * step;
    c->heardMs += 20;
    double rms = sqrt(sum2 / frame);
    c->peak = MAX(c->peak, rms);
    if (c->first && c->first.length < kOutRate * 2 * 10) {
      [c->first appendBytes:out length:sizeof(out)];
      if (c->first.length >= kOutRate * 2 * 10) {
        NSString *name = [NSString stringWithFormat:@"first-%s.wav", c->who];
        [self writeWav:c->first to:[_dir stringByAppendingPathComponent:name]];
        c->first = nil;
      }
    }
    BOOL loud = rms > MAX(150, c->noiseFloor * 2.5);
    if (!loud) {
      c->noiseFloor = c->noiseFloor * 0.98 + rms * 0.02;
    }
    if (loud) {
      if (!c->clip.length) {
        c->startMs = c->heardMs - 20;
      }
      c->speechMs += 20;
      c->silentMs = 0;
    } else if (c->clip.length) {
      c->silentMs += 20;
    }
    if (loud || c->clip.length) {
      [c->clip appendBytes:out length:sizeof(out)];
      c->clipPeak = MAX(c->clipPeak, rms);
    }
    [self flush:c force:NO];
  }
}

// a phrase ends after 0.6 s of quiet, or at 8 s; a clip with under 0.4 s of speech is dropped
- (void)flush:(Cutter *)c force:(BOOL)force {
  if (!c->clip.length) {
    return;
  }
  double ms = c->clip.length / 2.0 / kOutRate * 1000;
  if (!force && c->silentMs < 600 && ms < 8000) {
    return;
  }
  if (c->speechMs >= 400) {
    NSString *name = [NSString stringWithFormat:@"%04d-%s.wav", ++_n, c->who];
    NSString *path = [_dir stringByAppendingPathComponent:name];
    [self writeWav:c->clip to:path];
    NSLog(@"BrekekeAiAudio: clip %@ %.0f ms, speech %d ms", name, ms, c->speechMs);
    if (_listening) {
      [self sendEventWithName:@"aiAudioClip"
                         body:@{
                           @"who" : @(c->who),
                           @"path" : path,
                           @"at" : @(c->startMs),
                           @"ms" : @(ms),
                           @"speech" : @(c->speechMs),
                           @"peak" : @(lround(c->clipPeak)),
                           @"floor" : @(lround(c->noiseFloor)),
                           @"dropped" : @(c->droppedMs)
                         }];
    }
    c->droppedMs = 0;
  } else {
    c->droppedMs += c->speechMs;
  }
  c->clip = [NSMutableData data];
  c->silentMs = 0;
  c->speechMs = 0;
  c->clipPeak = 0;
}

- (void)writeWav:(NSData *)pcm to:(NSString *)path {
  uint32_t n = (uint32_t)pcm.length;
  uint32_t rate = (uint32_t)kOutRate;
  NSMutableData *d = [NSMutableData dataWithCapacity:44 + n];
  uint32_t u32;
  uint16_t u16;
  [d appendBytes:"RIFF" length:4];
  u32 = 36 + n;
  [d appendBytes:&u32 length:4];
  [d appendBytes:"WAVEfmt " length:8];
  u32 = 16;
  [d appendBytes:&u32 length:4];
  u16 = 1; // PCM
  [d appendBytes:&u16 length:2];
  u16 = 1; // mono
  [d appendBytes:&u16 length:2];
  [d appendBytes:&rate length:4];
  u32 = rate * 2;
  [d appendBytes:&u32 length:4];
  u16 = 2;
  [d appendBytes:&u16 length:2];
  u16 = 16;
  [d appendBytes:&u16 length:2];
  [d appendBytes:"data" length:4];
  [d appendBytes:&n length:4];
  [d appendData:pcm];
  [d writeToFile:path atomically:YES];
}

@end
