// Build from the project root with Clang/lld (no third-party runtime):
// clang++ --target=wasm32 -O3 -msimd128 -ffreestanding -nostdlib -fno-exceptions -fno-rtti \
//   -Wl,--no-entry -Wl,--export-memory -Wl,--strip-all \
//   tools/orbita-hour-integrator.cpp -o www/orbita/hour-integrator.wasm
extern "C" __attribute__((import_module("env"), import_name("expired"))) int expired();
using Vec = double __attribute__((vector_size(16)));
struct Properties {
  double mass, extent;
};
constexpr int maxBodies = 10, history = 7, pad = 5, extra = 2, duration = 3600;
// Older saved tracks store a complete hour at up to four nodes per second.
// New high-frequency tracks use short chunks in this same working buffer.
constexpr int capacity = (duration + extra) * 4 + history + pad + 1;
static Properties props[maxBodies];
// Three preceding two-second distances per body and the number of filled rows.
static double motionHistory[3 * maxBodies + 1];
// Conservative extrema of the same interpolated path accepted by clear().
enum Bounds { minX, maxX, minY, maxY, reach, gap, individual, groupMedian, windows, boundCount };
static double bounds[boundCount];
static Vec positions[capacity][maxBodies], initial[maxBodies][2];
static double min(double a, double b) { return a < b ? a : b; }
static double max(double a, double b) { return a > b ? a : b; }
static double dot(Vec a, Vec b) { return a[0] * b[0] + a[1] * b[1]; }
static double norm2(Vec a) { return dot(a, a); }

template <int N>
static inline __attribute__((always_inline)) bool accelerations(const Vec *q, Vec *a, double h2) {
  for (int i = 0; i < N; ++i) {
    a[i] = Vec{};
  }
  for (int i = 0; i < N; ++i) {
    for (int j = i + 1; j < N; ++j) {
      Vec d = q[j] - q[i];
      double d2 = norm2(d), inv3 = 1. / (d2 * __builtin_sqrt(d2));
      // A very close encounter calls for a finer time mesh; reject this proposal.
      if (!(inv3 * (props[i].mass + props[j].mass) * h2 < .12)) {
        return false;
      }
      a[i] += d * (inv3 * props[j].mass);
      a[j] -= d * (inv3 * props[i].mass);
    }
  }
  return true;
}

// Seed the multistep history backwards with fourth-order Runge-Kutta on small
// substeps. x(0), v(0) are the proposed split, with its original barycentre.
template <int N> static bool start(double h) {
  Vec q[N], v[N], tmp[N], a[N], b[N], c[N], d[N];
  for (int i = 0; i < N; ++i) {
    q[i] = initial[i][0];
    v[i] = initial[i][1];
  }
  double dt = -h / 8., h2 = dt * dt;
  for (int k = history; k >= 0; --k) {
    for (int i = 0; i < N; ++i) {
      positions[k][i] = q[i];
    }
    if (!k) {
      break;
    }
    for (int sub = 0; sub < 8; ++sub) {
      if (!accelerations<N>(q, a, h * h)) {
        return false;
      }
      for (int i = 0; i < N; ++i) {
        tmp[i] = q[i] + (dt * .5) * v[i];
      }
      if (!accelerations<N>(tmp, b, h * h)) {
        return false;
      }
      for (int i = 0; i < N; ++i) {
        tmp[i] += (h2 * .25) * a[i];
      }
      if (!accelerations<N>(tmp, c, h * h)) {
        return false;
      }
      for (int i = 0; i < N; ++i) {
        tmp[i] = q[i] + dt * v[i] + (h2 * .5) * b[i];
      }
      if (!accelerations<N>(tmp, d, h * h)) {
        return false;
      }
      for (int i = 0; i < N; ++i) {
        q[i] += dt * v[i] + (h2 / 6.) * (a[i] + b[i] + c[i]);
        v[i] += (dt / 6.) * (a[i] + 2. * (b[i] + c[i]) + d[i]);
      }
    }
  }
  return true;
}

// Exact bounds for the septic Hermite curve used by the renderer. With the
// centred eight-order velocity/acceleration/jerk stencils, each Bezier control's
// displacement from its matching control on the chord is a weighted sum of
// adjacent second differences. The absolute coefficient sums of the internal
// controls are 0.11973, 0.20925 and 0.25743 (then symmetric); 0.258 bounds all.
template <int N> static bool clear(int last, const double *maxSecond2, bool timed) {
  double radius[N];
  for (int i = 0; i < N; ++i) {
    radius[i] = props[i].extent + .258 * __builtin_sqrt(maxSecond2[i]) + .0001;
  }
  for (int k = history; k <= last; ++k) {
    if (timed && (k & 31) == 0 && expired()) return false;
    for (int i = 0; i < N; ++i) {
      Vec p = positions[k][i];
      double r = radius[i];
      bounds[minX] = min(bounds[minX], p[0] - r);
      bounds[maxX] = max(bounds[maxX], p[0] + r);
      bounds[minY] = min(bounds[minY], p[1] - r);
      bounds[maxY] = max(bounds[maxY], p[1] + r);
      const Vec centre = {500., 280.};
      bounds[reach] = max(bounds[reach], __builtin_sqrt(norm2(p - centre)) + r);
      if (!(p[0] > 220 + r && p[0] < 780 - r && p[1] > r && p[1] < 560 - r)) {
        return false;
      }
    }
    if (k == history) {
      continue;
    }
    for (int i = 0; i < N; ++i) {
      for (int j = i + 1; j < N; ++j) {
        double need = radius[i] + radius[j] + 1.;
        Vec a = positions[k - 1][j] - positions[k - 1][i], b = positions[k][j] - positions[k][i];
        if ((a[0] > need && b[0] > need) || (a[0] < -need && b[0] < -need) ||
            (a[1] > need && b[1] > need) || (a[1] < -need && b[1] < -need)) {
          continue;
        }
        Vec d = b - a;
        double d2 = norm2(d);
        double u = d2 > 0 ? min(1., max(0., -dot(a, d) / d2)) : 0.;
        if (!(norm2(a + u * d) > need * need)) {
          return false;
        }
      }
    }
  }
  return true;
}

// Sum the short chords between actual interpolation nodes so that a quick
// binary cannot appear stationary just because it completed a revolution.
template <int N> static bool moving(const double *distances, double seconds, double individual, double group) {
  double sorted[N];
  for (int i = 0; i < N; ++i) {
    const double d = distances[i];
    if (!(d >= individual * seconds)) return false;
    int j = i;
    while (j && sorted[j - 1] > d) { sorted[j] = sorted[j - 1]; --j; }
    sorted[j] = d;
  }
  const double median = .5 * (sorted[(N - 1) / 2] + sorted[N / 2]) / seconds;
  bounds[Bounds::individual] = min(bounds[Bounds::individual], sorted[0] / seconds);
  bounds[groupMedian] = min(bounds[groupMedian], median);
  ++bounds[windows];
  return median >= group;
}

template <int N> static bool forecast(int twiceRate, bool continuation, int seconds, double minSpeed, double groupSpeed, bool opening, bool timed) {
  double h = 2. / twiceRate, h2 = h * h;
  const int last = history + (seconds + extra) * twiceRate / 2;
  if (last + pad >= capacity) return false;
  if (!continuation && !start<N>(h)) {
    return false;
  }
  Vec acceleration[8][N], delta[N];
  double maxSecond2[N]{};
  const int known = continuation ? history + pad : history;
  for (int k = 0; k <= known; ++k) {
    if (!accelerations<N>(positions[k], acceleration[k & 7], h2)) {
      return false;
    }
    if (k > 0 && k < known) {
      for (int i = 0; i < N; ++i) {
        Vec second = positions[k + 1][i] - 2. * positions[k][i] + positions[k - 1][i];
        maxSecond2[i] = max(maxSecond2[i], norm2(second));
      }
    }
  }
  for (int i = 0; i < N; ++i) {
    delta[i] = positions[known][i] - positions[known - 1][i];
  }
  // Explicit eight-step Stoermer: integrate the degree-seven interpolant to
  // the accelerations against (1-|s|) on [-1,1]. One new force per node.
  const double coeff[8] = {22081. / 15120., -4511. / 2240.,   40933. / 10080., -300227. / 60480.,
                           9857. / 2520.,   -39017. / 20160., 3319. / 6048.,   -275. / 4032.};
  const double corrected[8] = {275. / 4032.,     13831. / 15120., -2099. / 20160., 811. / 3360.,
                               -11477. / 60480., 29. / 315.,      -517. / 20160.,  19. / 6048.};
  double chord[N]{};
  int nextMotion = history + twiceRate;
  const int motionEnd = history + seconds * twiceRate / 2;
  int previous = (int)motionHistory[3 * maxBodies];
  // Continuations have several known positions beyond their local t=0.
  for (int k = history; minSpeed > 0 && k < known; ++k)
    for (int i = 0; i < N; ++i)
      chord[i] += __builtin_sqrt(norm2(positions[k + 1][i] - positions[k][i]));
  for (int k = known; k < last + pad; ++k) {
    if (timed && (k & 31) == 0 && expired()) return false;

    Vec predicted[N];
    for (int i = 0; i < N; ++i) {
      Vec second{};
      for (int j = 0; j < 8; ++j) {
        second += coeff[j] * acceleration[(k - j) & 7][i];
      }
      predicted[i] = positions[k][i] + delta[i] + second * h2;
    }
    if (!accelerations<N>(predicted, acceleration[(k + 1) & 7], h2)) {
      return false;
    }
    for (int i = 0; i < N; ++i) {
      Vec second{};
      for (int j = 0; j < 8; ++j) {
        second += corrected[j] * acceleration[(k + 1 - j) & 7][i];
      }
      second *= h2;
      maxSecond2[i] = max(maxSecond2[i], norm2(second));
      delta[i] += second;
      positions[k + 1][i] = positions[k][i] + delta[i];
    }
    if (minSpeed > 0 && k < motionEnd) {
      for (int i = 0; i < N; ++i)
        chord[i] += __builtin_sqrt(norm2(positions[k + 1][i] - positions[k][i]));
      if (k + 1 == nextMotion) {
        if (opening && !previous && !moving<N>(chord, 2, minSpeed, groupSpeed)) return false;
        double sums[N];
        for (int i = 0; i < N; ++i) {
          sums[i] = chord[i] + motionHistory[i] + motionHistory[maxBodies + i] + motionHistory[2 * maxBodies + i];
          motionHistory[i] = motionHistory[maxBodies + i];
          motionHistory[maxBodies + i] = motionHistory[2 * maxBodies + i];
          motionHistory[2 * maxBodies + i] = chord[i];
          chord[i] = 0;
        }
        if (previous == 3 && !moving<N>(sums, 8, minSpeed, groupSpeed)) return false;
        if (previous < 3) ++previous;
        nextMotion += twiceRate;
      }
    }
    // Sample the numerical defect through pericentres. A resolved Newtonian
    // orbit has the same acceleration in the position stencil and force law.
    if ((k & 3) == 0) {
      const int m = k - 3;
      for (int i = 0; i < N; ++i) {
        Vec curvature =
            (1.6 * (positions[m - 1][i] + positions[m + 1][i]) -
             .2 * (positions[m - 2][i] + positions[m + 2][i]) +
             (8. / 315.) * (positions[m - 3][i] + positions[m + 3][i]) -
             (1. / 560.) * (positions[m - 4][i] + positions[m + 4][i]) - (205. / 72.) * positions[m][i]);
        Vec force = acceleration[m & 7][i] * h2;
        if (norm2(curvature - force) > 25.e-12 * (h2 * h2 + norm2(force))) {
          return false;
        }
      }
    }
  }
  motionHistory[3 * maxBodies] = previous;
  return clear<N>(last, maxSecond2, timed);
}

#define EXPORTED(name) extern "C" __attribute__((export_name(#name)))
EXPORTED(bounds_ptr) unsigned bounds_ptr() { return (unsigned)bounds; }
EXPORTED(motion_ptr) unsigned motion_ptr() { return (unsigned)motionHistory; }
EXPORTED(params_ptr) unsigned params_ptr() { return (unsigned)props; }
EXPORTED(state_ptr) unsigned state_ptr() { return (unsigned)initial; }
EXPORTED(frames_ptr) unsigned frames_ptr() { return (unsigned)positions; }
EXPORTED(predict) bool predict(int count, int twiceRate, bool continuation, int seconds, double minSpeed, double groupSpeed, bool opening, bool timed) {
  if (twiceRate < 1 || twiceRate > 512 || seconds <= 0 || seconds > duration) {
    return false;
  }
  bounds[minX] = bounds[minY] = bounds[Bounds::individual] = bounds[groupMedian] = __builtin_inf();
  bounds[maxX] = bounds[maxY] = -__builtin_inf();
  bounds[reach] = bounds[windows] = 0;
  bounds[gap] = 1.; // Every pair passed the extra unit of separation in clear().
  using Predictor = decltype(&forecast<4>);
  static constexpr Predictor predictors[] = {
      forecast<4>, forecast<5>, forecast<6>, forecast<7>, forecast<8>, forecast<9>, forecast<10>};
  return count >= 4 && count <= maxBodies &&
      predictors[count - 4](twiceRate, continuation, seconds, minSpeed, groupSpeed, opening, timed);
}
