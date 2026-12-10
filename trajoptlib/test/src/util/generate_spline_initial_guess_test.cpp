// Copyright (c) TrajoptLib contributors

#include <cmath>
#include <cstddef>
#include <numbers>
#include <vector>

#include <catch2/catch_approx.hpp>
#include <catch2/catch_test_macros.hpp>
#include <trajopt/differential_trajectory_generator.hpp>
#include <trajopt/geometry/pose2.hpp>

using Catch::Approx;

namespace {

trajopt::DifferentialSolution initial_guess(const trajopt::Pose2d& start,
                                            const trajopt::Pose2d& end) {
  trajopt::DifferentialPathBuilder path;
  path.pose_wpt(0, start);
  path.pose_wpt(1, end);
  path.set_control_interval_counts({10});
  return path.calculate_spline_initial_guess();
}

}  // namespace

TEST_CASE("Spline initial guess - Differential rotation in place",
          "[SplineInitialGuess]") {
  const auto guess = initial_guess({2.0, 3.0, 0.0}, {2.0, 3.0, 1.5});

  REQUIRE(guess.heading.size() == 11);
  for (size_t i = 0; i < guess.heading.size(); ++i) {
    CHECK(guess.x[i] == Approx(2.0));
    CHECK(guess.y[i] == Approx(3.0));
    if (i > 0) {
      CHECK(guess.heading[i] > guess.heading[i - 1]);
    }
  }
  CHECK(guess.heading.front() == Approx(0.0).margin(1e-9));
  CHECK(guess.heading.back() == Approx(1.5));
}

TEST_CASE("Spline initial guess - Differential heading is continuous",
          "[SplineInitialGuess]") {
  using std::numbers::pi;

  for (const auto& guess : {
           initial_guess({2.0, 2.0, 3.0}, {2.0, 2.0, -3.0}),
           initial_guess({3.0, 2.0, pi}, {1.0, 2.0, pi}),
           initial_guess({3.0, 2.0, pi}, {1.0, 2.0, -pi}),
           initial_guess({4.0, 2.0, 3.0}, {1.0, 2.2, -2.8}),
       }) {
    for (size_t i = 1; i < guess.heading.size(); ++i) {
      CHECK(std::abs(guess.heading[i] - guess.heading[i - 1]) < 1.0);
    }
  }
}
