// Copyright (c) TrajoptLib contributors

#pragma once

#include <stdint.h>

#include <cstddef>
#include <functional>
#include <vector>

#include "trajopt/constraint/constraint.hpp"
#include "trajopt/constraint/keep_out_polygon_constraint.hpp"
#include "trajopt/util/symbol_exports.hpp"

namespace trajopt {

/// A path waypoint.
struct TRAJOPT_DLLEXPORT Waypoint {
  /// Instantaneous constraints at the waypoint.
  std::vector<Constraint> waypoint_constraints;

  /// Continuous constraints along the segment.
  std::vector<Constraint> segment_constraints;
};

/// A polygon the robot must stay out of over a range of waypoints.
struct TRAJOPT_DLLEXPORT KeepOutPolygon {
  /// Index of the first waypoint in the range.
  size_t from_index;

  /// Index of the last waypoint in the range.
  size_t to_index;

  /// The constraint to apply to the range.
  KeepOutPolygonConstraint constraint;
};

/// A path.
///
/// @tparam Drivetrain The drivetrain type (e.g., swerve, differential).
/// @tparam Solution The solution type (e.g., swerve, differential).
template <typename Drivetrain, typename Solution>
struct TRAJOPT_DLLEXPORT Path {
  /// Waypoints along the path.
  std::vector<Waypoint> waypoints;

  /// Polygons the robot must stay out of.
  std::vector<KeepOutPolygon> keep_out_polygons;

  /// Drivetrain of the robot.
  Drivetrain drivetrain;

  /// A vector of callbacks to be called with the intermediate solution and a
  /// user-specified handle at every iteration of the solver.
  std::vector<std::function<void(const Solution& solution, int64_t handle)>>
      callbacks;
};

}  // namespace trajopt
