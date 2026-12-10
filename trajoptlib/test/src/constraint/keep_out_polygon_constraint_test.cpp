// Copyright (c) TrajoptLib contributors

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <limits>
#include <utility>
#include <vector>

#include <catch2/catch_test_macros.hpp>
#include <trajopt/geometry/translation2.hpp>
#include <trajopt/swerve_trajectory_generator.hpp>

using trajopt::Translation2d;

namespace {

constexpr double BUMPER = 0.4;

const std::vector<Translation2d> BOX{
    {3.0, 1.5}, {4.0, 1.5}, {4.0, 2.5}, {3.0, 2.5}};

trajopt::SwervePathBuilder make_path() {
  trajopt::SwervePathBuilder path;
  path.set_drivetrain({.mass = 45,
                       .moi = 6,
                       .wheel_radius = 0.04,
                       .wheel_max_angular_velocity = 70,
                       .wheel_max_torque = 2,
                       .wheel_cof = 1.5,
                       .modules = {{+0.3, +0.3},
                                   {+0.3, -0.3},
                                   {-0.3, +0.3},
                                   {-0.3, -0.3}}});
  path.set_bumpers(BUMPER, BUMPER, BUMPER, BUMPER);
  return path;
}

/// Returns the distance between the robot and the box along the axis that
/// separates them the most. It's negative if they overlap.
double separation(double x, double y, double cos, double sin) {
  std::vector<Translation2d> robot;
  for (const auto& [px, py] : {std::pair{+BUMPER, +BUMPER},
                               {-BUMPER, +BUMPER},
                               {-BUMPER, -BUMPER},
                               {+BUMPER, -BUMPER}}) {
    robot.emplace_back(x + px * cos - py * sin, y + px * sin + py * cos);
  }

  double best = -std::numeric_limits<double>::infinity();
  for (const auto& normal : {Translation2d{1.0, 0.0}, Translation2d{-1.0, 0.0},
                             Translation2d{0.0, 1.0}, Translation2d{0.0, -1.0},
                             Translation2d{cos, sin}, Translation2d{-cos, -sin},
                             Translation2d{-sin, cos},
                             Translation2d{sin, -cos}}) {
    double robot_min = std::numeric_limits<double>::infinity();
    for (const auto& point : robot) {
      robot_min = std::min(robot_min, normal.dot(point));
    }
    double box_max = -std::numeric_limits<double>::infinity();
    for (const auto& point : BOX) {
      box_max = std::max(box_max, normal.dot(point));
    }
    best = std::max(best, robot_min - box_max);
  }
  return best;
}

}  // namespace

TEST_CASE("KeepOutPolygonConstraint - Segment goes around",
          "[KeepOutPolygonConstraint]") {
  auto path = make_path();
  path.pose_wpt(0, {1.0, 2.0, 0.0});
  path.pose_wpt(1, {6.0, 2.0, 0.0});
  path.wpt_linear_velocity_max_magnitude(0, 0.0);
  path.wpt_linear_velocity_max_magnitude(1, 0.0);
  path.sgmt_keep_out_polygon(0, 1, BOX);
  path.set_control_interval_counts({40});

  trajopt::SwerveTrajectoryGenerator generator{path};
  auto solution = generator.generate();
  REQUIRE(solution);

  // Check between samples too, since the robot shouldn't jump over the box
  constexpr int STEPS = 10;
  for (size_t i = 0; i + 1 < solution->x.size(); ++i) {
    for (int step = 0; step <= STEPS; ++step) {
      auto lerp = [&](const std::vector<double>& values) {
        return std::lerp(values[i], values[i + 1],
                         static_cast<double>(step) / STEPS);
      };
      double cos = lerp(solution->thetacos);
      double sin = lerp(solution->thetasin);
      double norm = std::hypot(cos, sin);

      CAPTURE(i, step);
      CHECK(separation(lerp(solution->x), lerp(solution->y), cos / norm,
                       sin / norm) > 0.0);
    }
  }
}

TEST_CASE("KeepOutPolygonConstraint - Waypoint inside polygon is infeasible",
          "[KeepOutPolygonConstraint]") {
  auto path = make_path();
  path.pose_wpt(0, {1.0, 2.0, 0.0});
  path.pose_wpt(1, {3.5, 2.0, 0.0});
  path.wpt_keep_out_polygon(1, BOX);
  path.set_control_interval_counts({20});

  trajopt::SwerveTrajectoryGenerator generator{path};
  CHECK_FALSE(generator.generate());
}
