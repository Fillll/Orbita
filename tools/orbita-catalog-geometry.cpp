// Development tool for import-orbita-catalog.py. Units are G=1 and m3=1.
// Integrate the two relative position/velocity vectors with classical RK4.
#include <algorithm>
#include <array>
#include <cmath>
#include <iomanip>
#include <iostream>

using State = std::array<double, 8>;
using Masses = std::array<double, 3>;

State derivative(const State& s, const Masses& m) {
    const double x = s[0], y = s[1], u = s[2], v = s[3];
    const double dx = u - x, dy = v - y;
    auto inverseCube = [](double x, double y) {
        const double r2 = x * x + y * y;
        return 1.0 / (r2 * std::sqrt(r2));
    };
    const double f12 = inverseCube(x, y), f13 = inverseCube(u, v), f23 = inverseCube(dx, dy);
    return {s[4], s[5], s[6], s[7],
        -(m[0]+m[1])*x*f12 + m[2]*(dx*f23-u*f13),
        -(m[0]+m[1])*y*f12 + m[2]*(dy*f23-v*f13),
        -(m[0]+m[2])*u*f13 - m[1]*(dx*f23+x*f12),
        -(m[0]+m[2])*v*f13 - m[1]*(dy*f23+y*f12)};
}

State advance(State s, const State& velocity, double dt) {
    for (size_t i = 0; i < s.size(); ++i) s[i] += velocity[i] * dt;
    return s;
}

struct Orbit {
    double extent = 0, rotation = 0, residual = 1e20;
    std::array<double, 3> minDistance{1e20, 1e20, 1e20};
};

Orbit measure(const State& initial, const Masses& m, double period, double theta, double refinement) {
    Orbit orbit;
    State s = initial;
    const double mass = m[0]+m[1]+m[2];
    double t = 0;
    while (t < period) {
        const std::array<double, 3> radii{std::hypot(s[0],s[1]), std::hypot(s[2],s[3]),
            std::hypot(s[2]-s[0],s[3]-s[1])};
        for (int i = 0; i < 3; i++) orbit.minDistance[i] = std::min(orbit.minDistance[i], radii[i]);
        const double r = *std::min_element(radii.begin(), radii.end());
        const double cx = -(m[1]*s[0]+m[2]*s[2])/mass, cy = -(m[1]*s[1]+m[2]*s[3])/mass;
        orbit.extent = std::max({orbit.extent, std::hypot(cx,cy), std::hypot(cx+s[0],cy+s[1]), std::hypot(cx+s[2],cy+s[3])});
        const double step = refinement * std::min(period/400, .04 * std::sqrt(r*r*r/mass));
        const double dt = std::min(period-t, step);
        if (!(t + dt > t)) return orbit;
        const State a = derivative(s,m), b = derivative(advance(s,a,dt/2),m);
        const State c = derivative(advance(s,b,dt/2),m), d = derivative(advance(s,c,dt),m);
        for (int i = 0; i < 8; ++i) s[i] += (dt/6)*(a[i]+2*b[i]+2*c[i]+d[i]);
        t += dt;
    }

    // Catalogue angles refer to the rotating frame. Determine the actual signed
    // rotation of the inertial state at return, including for unwrapped angles.
    for (double angle : {theta, -theta}) {
        double error = 0;
        for (int i = 0; i < 8; i += 2) {
            const double x = std::cos(angle)*initial[i] - std::sin(angle)*initial[i+1];
            const double y = std::sin(angle)*initial[i] + std::cos(angle)*initial[i+1];
            const double unit = i < 4 ? orbit.extent : std::sqrt(mass/orbit.extent);
            error = std::max(error, std::hypot(s[i]-x, s[i+1]-y)/unit);
        }
        if (error < orbit.residual) {
            orbit.rotation = angle;
            orbit.residual = error;
        }
    }
    return orbit;
}

int main() {
    double m1,m2,x,v1,v2,period,theta;
    std::cout << std::setprecision(15);
    while (std::cin >> m1 >> m2 >> x >> v1 >> v2 >> period >> theta) {
        const State s{1-x,0,-x,0, 0,v2-v1,0,-(m1*v1+m2*v2)-v1};
        Orbit orbit;
        for (double refinement : {1.0, .5, .25, .125}) {
            orbit = measure(s, {m1,m2,1}, period, theta, refinement);
            if (orbit.residual < .00005) break;
        }
        std::cout << orbit.extent << ' ' << orbit.rotation << ' ' << orbit.residual;
        for (double distance : orbit.minDistance) std::cout << ' ' << distance;
        std::cout << '\n';
    }
}
