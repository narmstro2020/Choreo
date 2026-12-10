// Copyright (c) TrajoptLib contributors

#pragma once

#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstddef>
#include <limits>
#include <span>
#include <utility>
#include <vector>

#include <sleipnir/autodiff/variable.hpp>
#include <sleipnir/optimization/problem.hpp>

#include "trajopt/geometry/pose2.hpp"
#include "trajopt/geometry/translation2.hpp"
#include "trajopt/util/symbol_exports.hpp"

namespace trajopt {

/// Keeps the robot's bumpers outside of a convex polygon.
///
/// Two convex shapes don't overlap if and only if a line separates them, so
/// this adds decision variables for a separating line to the problem.
///
/// Unlike other constraints, this applies to a sequence of poses instead of one
/// at a time. Each pair of consecutive poses shares a separating line, so the
/// robot can't pass through the polygon between samples.
class TRAJOPT_DLLEXPORT KeepOutPolygonConstraint {
 public:
  /// Constructs a KeepOutPolygonConstraint.
  ///
  /// @param robot_points Vertices of the robot's bumpers. Must be convex.
  /// @param field_points Vertices of the keep-out polygon. Must be convex.
  /// @param min_distance Minimum distance between the bumpers and the polygon.
  ///     Must be positive.
  explicit KeepOutPolygonConstraint(std::vector<Translation2d> robot_points,
                                    std::vector<Translation2d> field_points,
                                    double min_distance)
      : m_robot_points{std::move(robot_points)},
        m_field_points{std::move(field_points)},
        m_min_distance{min_distance} {
    assert(!m_robot_points.empty());
    assert(!m_field_points.empty());
    assert(min_distance > 0.0);
  }

  /// Applies this constraint to the given problem.
  ///
  /// @param problem The optimization problem.
  /// @param poses The robot's consecutive poses. Must already have their
  ///     initial guesses.
  void apply(slp::Problem<double>& problem,
             std::span<Pose2v<double>> poses) const {
    if (poses.size() == 1) {
      separate(problem, poses);
    }
    for (size_t i = 0; i + 1 < poses.size(); ++i) {
      separate(problem, poses.subspan(i, 2));
    }
  }

 private:
  std::vector<Translation2d> m_robot_points;
  std::vector<Translation2d> m_field_points;
  double m_min_distance;

  /// A line with the robot on the side its normal points to.
  struct Line {
    /// Unit normal vector.
    Translation2d normal;
    /// Distance from the origin along the normal.
    double offset;
  };

  /// Constrains the robot at all given poses to be on the other side of some
  /// line from the polygon.
  ///
  /// @param problem The optimization problem.
  /// @param poses The robot's poses.
  void separate(slp::Problem<double>& problem,
                std::span<Pose2v<double>> poses) const {
    // Use coordinates relative to the polygon to keep the offset small
    Translation2d center{0.0, 0.0};
    for (const auto& point : m_field_points) {
      center = center + point / static_cast<double>(m_field_points.size());
    }

    std::vector<Translation2d> polygon;
    for (const auto& point : m_field_points) {
      polygon.push_back(point - center);
    }

    std::vector<Translation2v<double>> robot;
    std::vector<Translation2d> robot_guess;
    for (const auto& pose : poses) {
      for (const auto& point : m_robot_points) {
        auto corner =
            pose.translation() + point.rotate_by(pose.rotation()) - center;
        robot.push_back(corner);
        robot_guess.emplace_back(slp::Variable{corner.x()}.value(),
                                 slp::Variable{corner.y()}.value());
      }
    }

    auto guess = guess_line(polygon, robot_guess);

    auto normal_x = problem.decision_variable();
    auto normal_y = problem.decision_variable();
    auto offset = problem.decision_variable();
    normal_x.set_value(guess.normal.x());
    normal_y.set_value(guess.normal.y());
    offset.set_value(guess.offset);
    Translation2v<double> normal{normal_x, normal_y};

    // The separation below is |normal| times the true distance, so limiting the
    // norm to 1 makes the true distance at least min_distance. This solves more
    // reliably than requiring a norm of exactly 1.
    problem.subject_to(normal.squared_norm() <= 1.0);
    for (const auto& point : polygon) {
      problem.subject_to(normal.dot(point) <= offset);
    }
    for (const auto& point : robot) {
      problem.subject_to(normal.dot(point) >= offset + m_min_distance);
    }
  }

  /// Finds the line that best separates the robot from the polygon.
  ///
  /// @param polygon The polygon's vertices.
  /// @param robot The robot's vertices at every pose.
  /// @return The line with the most separation, or the least overlap if the
  ///     shapes can't be separated.
  Line guess_line(std::span<const Translation2d> polygon,
                  std::span<const Translation2d> robot) const {
    Line best{{1.0, 0.0}, 0.0};
    double best_separation = -std::numeric_limits<double>::infinity();

    auto consider = [&](const Translation2d& direction) {
      double norm = direction.norm();
      if (norm < 1e-9) {
        return;
      }
      auto normal = direction / norm;

      double polygon_max = -std::numeric_limits<double>::infinity();
      for (const auto& point : polygon) {
        polygon_max = std::max(polygon_max, normal.dot(point));
      }
      double robot_min = std::numeric_limits<double>::infinity();
      for (const auto& point : robot) {
        robot_min = std::min(robot_min, normal.dot(point));
      }

      if (double separation = robot_min - polygon_max;
          separation > best_separation) {
        best_separation = separation;
        // Leave the same slack on both sides, given that only the robot needs to
        // keep its distance from the line
        best = {normal, (polygon_max + robot_min - m_min_distance) / 2.0};
      }
    };

    // For convex polygons, the best line is always parallel to one of the edges
    auto consider_edges = [&](std::span<const Translation2d> points) {
      for (size_t i = 0; i < points.size(); ++i) {
        auto edge = points[(i + 1) % points.size()] - points[i];
        consider({edge.y(), -edge.x()});
        consider({-edge.y(), edge.x()});
      }
    };
    consider_edges(polygon);
    for (size_t i = 0; i < robot.size(); i += m_robot_points.size()) {
      consider_edges(robot.subspan(i, m_robot_points.size()));
    }

    return best;
  }
};

}  // namespace trajopt
