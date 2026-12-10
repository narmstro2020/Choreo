use crate::generation::angle_modulus;
use crate::izip;
use crate::spec::trajectory::ConstraintData::{MaxAngularVelocity, PointAt};
use crate::spec::trajectory::{ConstraintIDX, ConstraintScope, DriveType, Parameters, aim_angle};
use crate::{ChoreoError, ChoreoResult};

/// The largest difference between headings, in radians, that the solver
/// tolerates when the angular velocity between them is constrained to 0.
const HEADING_TOLERANCE: f64 = 1e-5;

/// Whether two headings are the same direction, such as 180 and -180 degrees.
fn headings_match(a: f64, b: f64) -> bool {
    angle_modulus(a - b).abs() <= HEADING_TOLERANCE
}

// This should be used before sending to solver
pub fn adjust_headings(params: &mut Parameters<f64>, drive_type: DriveType) -> ChoreoResult<()> {
    let new_headings = calculate_adjusted_headings(params, drive_type)?;
    // new_headings, set to file
    for (i, &h) in new_headings.iter().enumerate() {
        params.waypoints[i].heading = h;
    }
    Ok(())
}

pub fn calculate_adjusted_headings(
    params: &Parameters<f64>,
    drive_type: DriveType,
) -> ChoreoResult<Vec<f64>> {
    let waypoints = &params.waypoints;

    let num_wpts = waypoints.len();
    let mut new_headings = vec![0f64; num_wpts];

    let mut wpt_has_point_at = vec![0u8; num_wpts];
    let mut sgmt_has_point_at = vec![0u8; num_wpts];
    let mut wpt_has_0_ang_vel = vec![0u8; num_wpts];
    let mut sgmt_has_0_ang_vel = vec![0u8; num_wpts];
    let mut point_at_conflicts = vec![None; num_wpts];
    let mut headings_from_constraints = vec![None; num_wpts];

    let (_, constraints_idx) = fix_constraint_indices(params);

    // find pose waypoints
    for (w, maybe_h) in waypoints.iter().zip(headings_from_constraints.iter_mut()) {
        if w.fix_heading {
            *maybe_h = Some(w.heading);
        }
    }

    // count constraint references
    for constraint in &constraints_idx {
        let from = constraint.from;
        let to_opt = constraint.to;
        match constraint.data {
            MaxAngularVelocity { max: 0.0 } => {
                if let Some(to) = to_opt {
                    wpt_has_0_ang_vel[from..=to]
                        .iter_mut()
                        .for_each(|count| *count += 1);
                    sgmt_has_0_ang_vel[from..to]
                        .iter_mut()
                        .for_each(|count| *count += 1);
                } else {
                    wpt_has_0_ang_vel[from] += 1;
                }
            }
            PointAt {
                x,
                y,
                tolerance,
                flip,
                angle,
            } => {
                if to_opt.is_some() && matches!(drive_type, DriveType::Differential) {
                    // Constraint generation ignores these too
                    continue;
                }
                let to = to_opt.unwrap_or(from);
                for wpt_idx in from..=to {
                    wpt_has_point_at[wpt_idx] += 1;
                    if wpt_idx < to {
                        sgmt_has_point_at[wpt_idx] += 1;
                    }

                    let new_x = x - waypoints[wpt_idx].x;
                    let new_y = y - waypoints[wpt_idx].y;
                    let heading = angle_modulus(new_y.atan2(new_x) - aim_angle(flip, angle));

                    let wpt = &waypoints[wpt_idx];
                    if wpt.fix_translation && new_x.hypot(new_y) < HEADING_TOLERANCE {
                        point_at_conflicts[wpt_idx]
                            .get_or_insert("On top of the Point At target".to_string());
                    } else if wpt.fix_heading {
                        let error = angle_modulus(wpt.heading - heading).abs();
                        if error > tolerance + HEADING_TOLERANCE {
                            point_at_conflicts[wpt_idx].get_or_insert(format!(
                                "Pose is aimed {:.1}° away from the Point At target, but the tolerance is {:.1}°",
                                error.to_degrees(),
                                tolerance.to_degrees()
                            ));
                        }
                    }
                    headings_from_constraints[wpt_idx].get_or_insert(heading);
                }
            }
            _ => {}
        }
    }

    println!(
        "heading conflict references:\n
    {wpt_has_point_at:?} - wpt_has_point_at\n
    {sgmt_has_point_at:?} - sgmt_has_point_at\n
    {wpt_has_0_ang_vel:?} - wpt_has_0_ang_vel\n
    {sgmt_has_0_ang_vel:?} - sgmt_has_0_ang_vel\n
    {headings_from_constraints:?} - headings_from_constraints"
    );

    // conflict checking
    for (idx_i, &sgmt_0v, &_wpt_0v, &sgmt_pa, &wpt_pa, wpt) in izip!(
        0..,
        &sgmt_has_0_ang_vel,
        &wpt_has_0_ang_vel,
        &sgmt_has_point_at,
        &wpt_has_point_at,
        waypoints
    ) {
        if idx_i == 0 && !wpt.fix_heading {
            return Err(ChoreoError::HeadingConflict(
                1,
                "First waypoints must have fixed heading.".to_string(),
            ));
        }
        if sgmt_0v >= 1 && sgmt_pa >= 1 {
            return Err(ChoreoError::HeadingConflict(
                idx_i + 1,
                "Segment has a 0 maxAngVel and Point At".to_string(),
            ));
        }
        if wpt_pa > 1 || sgmt_pa > 1 {
            return Err(ChoreoError::HeadingConflict(
                idx_i + 1,
                "Waypoint has multiple Point At constraints.".to_string(),
            ));
        }
        if idx_i > 0 && sgmt_pa > 0 {
            for idx in (0..idx_i - 1).rev() {
                if sgmt_has_0_ang_vel[idx] > 0 {
                    if waypoints[idx].fix_heading || waypoints[idx + 1].fix_heading {
                        return Err(ChoreoError::HeadingConflict(
                            idx_i + 1,
                            "0 maxAngVel with a Pose prior to Point At".to_string(),
                        ));
                    }
                } else {
                    break;
                }
            }
        }
        if idx_i < num_wpts - 1 && sgmt_pa > 0 {
            for idx in idx_i + 1..num_wpts - 1 {
                if sgmt_has_0_ang_vel[idx] > 0 {
                    if waypoints[idx].fix_heading || waypoints[idx + 1].fix_heading {
                        return Err(ChoreoError::HeadingConflict(
                            idx_i + 1,
                            "0 maxAngVel with a Pose after Point At".to_string(),
                        ));
                    }
                } else {
                    break;
                }
            }
        }
        if let Some(conflict) = &point_at_conflicts[idx_i] {
            return Err(ChoreoError::HeadingConflict(idx_i + 1, conflict.clone()));
        }
    }

    // The heading can't change in a 0 angular velocity range,
    // so check that all pose waypoints within each range have the same heading.
    // Only holonomic drives can hold a heading while moving in any direction,
    // so other drives can't have more than one pose waypoint in each range.
    let holonomic = matches!(drive_type, DriveType::Swerve);
    let mut range_pose: Option<usize> = None;
    for (idx, wpt) in waypoints.iter().enumerate() {
        if idx > 0 && sgmt_has_0_ang_vel[idx - 1] == 0 {
            // this waypoint isn't connected to the previous one
            range_pose = None;
        }
        if !wpt.fix_heading {
            continue;
        }
        if let Some(pose) = range_pose {
            if !holonomic {
                return Err(ChoreoError::HeadingConflict(
                    idx + 1,
                    format!(
                        "Max Angular Velocity is 0, but waypoints {} and {} are both Pose waypoints. Only swerve drives support this",
                        pose + 1,
                        idx + 1
                    ),
                ));
            }
            if !headings_match(waypoints[pose].heading, wpt.heading) {
                return Err(ChoreoError::HeadingConflict(
                    idx + 1,
                    format!(
                        "Max Angular Velocity is 0, but waypoints {} and {} have different headings",
                        pose + 1,
                        idx + 1
                    ),
                ));
            }
        } else {
            range_pose = Some(idx);
        }
    }

    // adjust target headings for 0 angular velocity segments
    let mut last_fixed: Option<f64> = None;
    let mut start = None;
    for (wpt_idx, (&heading, is_zero_velocity)) in headings_from_constraints
        .clone()
        .iter()
        .zip(sgmt_has_0_ang_vel.iter().map(|&count| count > 0))
        .enumerate()
    {
        if is_zero_velocity {
            if let Some(h) = heading {
                last_fixed = Some(h);
            }
            if start.is_none() {
                start = Some(wpt_idx);
            }
        } else if start.is_some() {
            if last_fixed.is_none() {
                // check last waypoint
                match heading {
                    Some(h) => last_fixed = Some(h),
                    None => {
                        // all points in constraint were translation,
                        // so pick the pose before or after
                        let start = start.unwrap();
                        let heading_from_surrounding = headings_from_constraints[0..=start]
                            .iter()
                            .rev()
                            .chain(
                                headings_from_constraints[start..headings_from_constraints.len()]
                                    .iter(),
                            )
                            .find(|&&h| h.is_some());
                        if let Some(h) = heading_from_surrounding {
                            last_fixed = *h;
                        } else {
                            last_fixed = Some(0.0);
                        }
                    }
                }
            }
            // Pose waypoints keep their own heading, since equivalent headings
            // can be different numbers
            headings_from_constraints[start.unwrap()..=wpt_idx]
                .iter_mut()
                .zip(&waypoints[start.unwrap()..=wpt_idx])
                .filter(|(_, w)| !w.fix_heading)
                .for_each(|(x, _)| *x = last_fixed);
            start = None;
            last_fixed = None;
        }
    }

    // interpolate non fixed headings between fixed ones.
    let mut last_fixed_heading = (0, waypoints[0].heading);
    for (wpt_idx, &maybe_fixed_heading) in headings_from_constraints.iter().enumerate() {
        if let Some(target_heading) = maybe_fixed_heading {
            // set heading for fixed heading wpt
            new_headings[wpt_idx] = target_heading;

            // interpolate headings from last fixed idx
            let start = last_fixed_heading.1;
            let dtheta = angle_modulus(target_heading - start);
            new_headings
                .iter_mut()
                .take(wpt_idx) // up to not including current fixed heading wpt
                .skip(last_fixed_heading.0 + 1) // skip last fixed heading wpt
                .enumerate()
                .for_each(|(i, heading)| {
                    let scalar = (i + 1) as f64 / (wpt_idx - last_fixed_heading.0) as f64;
                    *heading = angle_modulus(start + scalar * dtheta);
                });
            last_fixed_heading = (wpt_idx, target_heading);
        }
    }

    // sanity check that fix heading waypoints are not modified
    if let Some((i, _)) = waypoints
        .iter()
        .enumerate()
        .filter(|(_, w)| w.fix_heading)
        .find(|(i, w)| w.heading != new_headings[*i])
    {
        return Err(ChoreoError::HeadingConflict(
            i + 1,
            "Fixed waypoint heading was modified.".to_string(),
        ));
    }
    println!("Adjusted headings: {new_headings:?}");

    Ok(new_headings)
}

// This is duplicated in constraints::ConstraintSetter
pub fn fix_scope(idx: usize, removed_idxs: &[usize]) -> usize {
    let mut to_subtract: usize = 0;
    for removed in removed_idxs {
        if *removed < idx {
            to_subtract += 1;
        }
    }
    idx - to_subtract
}

// This is duplicated in constraints::ConstraintSetter
pub fn fix_constraint_indices(params: &Parameters<f64>) -> (Vec<usize>, Vec<ConstraintIDX<f64>>) {
    let mut guess_points: Vec<usize> = Vec::new();
    let mut constraint_idx = Vec::<ConstraintIDX<f64>>::new();
    let num_wpts = params.waypoints.len();

    params
        .waypoints
        .iter()
        .enumerate()
        .filter(|(_, w)| w.is_initial_guess && !w.fix_heading && !w.fix_translation)
        .for_each(|(idx, _)| guess_points.push(idx));

    for constraint in params.get_enabled_constraints() {
        let from = constraint.from.get_idx(num_wpts);
        let to = constraint.to.as_ref().and_then(|id| id.get_idx(num_wpts));
        // from and to are None if they did not point to a valid waypoint.
        match from {
            None => {}
            Some(from_idx) => {
                let valid_wpt = to.is_none();
                let valid_sgmt = to.is_some();
                // Check for valid scope
                if match constraint.data.scope() {
                    ConstraintScope::Waypoint => valid_wpt,
                    ConstraintScope::Segment => valid_sgmt,
                    ConstraintScope::Both => valid_wpt || valid_sgmt,
                } {
                    let mut fixed_to = to;
                    let mut fixed_from = from_idx;
                    if let Some(to_idx) = to {
                        if to_idx < from_idx {
                            fixed_to = Some(from_idx);
                            fixed_from = to_idx;
                        }
                        if to_idx == from_idx {
                            if constraint.data.scope() == ConstraintScope::Segment {
                                continue;
                            }
                            fixed_to = None;
                        }
                    }
                    constraint_idx.push(ConstraintIDX {
                        from: fixed_from,
                        to: fixed_to,
                        data: constraint.data.snapshot(),
                        enabled: constraint.enabled,
                    });
                }
            }
        };
    }

    (guess_points, constraint_idx)
}

// taken from itertools
#[macro_export]
macro_rules! izip {
    // @closure creates a tuple-flattening closure for .map() call. usage:
    // @closure partial_pattern => partial_tuple , rest , of , iterators
    // eg. izip!( @closure ((a, b), c) => (a, b, c) , dd , ee )
    ( @closure $p:pat => $tup:expr ) => {
        |$p| $tup
    };

    // The "b" identifier is a different identifier on each recursion level thanks to hygiene.
    ( @closure $p:pat => ( $($tup:tt)* ) , $_iter:expr $( , $tail:expr )* ) => {
        $crate::izip!(@closure ($p, b) => ( $($tup)*, b ) $( , $tail )*)
    };

    // unary
    ($first:expr $(,)*) => {
        IntoIterator::into_iter($first)
    };

    // binary
    ($first:expr, $second:expr $(,)*) => {
        $crate::izip!($first)
            .zip($second)
    };

    // n-ary where n > 2
    ( $first:expr $( , $rest:expr )* $(,)* ) => {
        $crate::izip!($first)
            $(
                .zip($rest)
            )*
            .map(
                $crate::izip!(@closure a => (a) $( , $rest )*)
            )
    };
}

#[cfg(test)]
mod tests {
    use std::f64::consts::PI;

    use super::calculate_adjusted_headings;
    use crate::ChoreoError;
    use crate::spec::trajectory::{
        Constraint, ConstraintData, DriveType, Parameters, Waypoint, WaypointID,
    };

    /// Makes a path from headings, where `None` is a translation waypoint,
    /// and from ranges that have 0 max angular velocity.
    fn path(headings: &[Option<f64>], ranges: &[(usize, usize)]) -> Parameters<f64> {
        Parameters {
            waypoints: headings
                .iter()
                .enumerate()
                .map(|(i, heading)| Waypoint {
                    x: i as f64,
                    y: 0.0,
                    heading: heading.unwrap_or(0.0),
                    intervals: 40,
                    split: false,
                    fix_translation: true,
                    fix_heading: heading.is_some(),
                    override_intervals: false,
                    is_initial_guess: false,
                })
                .collect(),
            constraints: ranges
                .iter()
                .map(|&(from, to)| Constraint {
                    from: WaypointID::Idx(from),
                    to: Some(WaypointID::Idx(to)),
                    data: ConstraintData::MaxAngularVelocity { max: 0.0 },
                    enabled: true,
                })
                .collect(),
            target_dt: 0.05,
        }
    }

    fn assert_conflict(params: &Parameters<f64>, drive_type: DriveType, waypoint: usize) {
        match calculate_adjusted_headings(params, drive_type) {
            Err(ChoreoError::HeadingConflict(idx, _)) => assert_eq!(idx, waypoint),
            other => panic!("expected a heading conflict, got {other:?}"),
        }
    }

    #[test]
    fn zero_ang_vel_allows_matching_poses() {
        let params = path(&[Some(0.5), None, Some(0.5)], &[(0, 2)]);
        assert_eq!(
            calculate_adjusted_headings(&params, DriveType::Swerve).unwrap(),
            vec![0.5, 0.5, 0.5]
        );
    }

    #[test]
    fn zero_ang_vel_allows_equivalent_poses() {
        for (a, b) in [(PI, -PI), (0.0, 2.0 * PI), (PI / 2.0, 1.5708)] {
            let params = path(&[Some(a), Some(b)], &[(0, 1)]);
            assert_eq!(
                calculate_adjusted_headings(&params, DriveType::Swerve).unwrap(),
                vec![a, b]
            );
        }
    }

    #[test]
    fn zero_ang_vel_rejects_different_poses() {
        assert_conflict(
            &path(&[Some(0.0), Some(0.5)], &[(0, 1)]),
            DriveType::Swerve,
            2,
        );
        assert_conflict(
            &path(&[Some(0.0), None, Some(0.001)], &[(0, 2)]),
            DriveType::Swerve,
            3,
        );
        // Connected ranges act as one
        assert_conflict(
            &path(&[Some(0.0), None, Some(0.5)], &[(0, 1), (1, 2)]),
            DriveType::Swerve,
            3,
        );
    }

    #[test]
    fn zero_ang_vel_ranges_are_independent() {
        let params = path(
            &[Some(0.0), Some(0.0), Some(1.0), Some(1.0)],
            &[(0, 1), (2, 3)],
        );
        assert_eq!(
            calculate_adjusted_headings(&params, DriveType::Swerve).unwrap(),
            vec![0.0, 0.0, 1.0, 1.0]
        );
    }

    #[test]
    fn zero_ang_vel_allows_one_pose_on_differential() {
        let params = path(&[Some(0.5), None], &[(0, 1)]);
        assert_eq!(
            calculate_adjusted_headings(&params, DriveType::Differential).unwrap(),
            vec![0.5, 0.5]
        );
        assert_conflict(
            &path(&[Some(0.5), Some(0.5)], &[(0, 1)]),
            DriveType::Differential,
            2,
        );
    }

    /// Adds a Point At constraint with a target at (1, 1). `path` puts
    /// waypoints at (0, 0), (1, 0), and (2, 0).
    fn with_point_at(
        mut params: Parameters<f64>,
        to: Option<usize>,
        angle: Option<f64>,
    ) -> Parameters<f64> {
        params.constraints.push(Constraint {
            from: WaypointID::Idx(0),
            to: to.map(WaypointID::Idx),
            data: ConstraintData::PointAt {
                x: 1.0,
                y: 1.0,
                tolerance: 0.02,
                flip: false,
                angle,
            },
            enabled: true,
        });
        params
    }

    #[test]
    fn point_at_allows_aimed_poses() {
        let headings = [PI / 4.0 + 0.01, PI / 2.0, 3.0 * PI / 4.0];
        let params = with_point_at(path(&headings.map(Some), &[]), Some(2), None);
        assert_eq!(
            calculate_adjusted_headings(&params, DriveType::Swerve).unwrap(),
            headings
        );
    }

    #[test]
    fn point_at_rejects_misaimed_poses() {
        let params = path(&[Some(PI / 4.0), Some(PI / 2.0 + 0.1)], &[]);
        assert_conflict(&with_point_at(params, Some(1), None), DriveType::Swerve, 2);
    }

    #[test]
    fn point_at_aims_side_of_robot() {
        // The left side points at the target, so the front is 90° clockwise
        let params = with_point_at(path(&[Some(-PI / 4.0), None], &[]), Some(1), Some(PI / 2.0));
        let headings = calculate_adjusted_headings(&params, DriveType::Swerve).unwrap();
        assert!(headings[1].abs() < 1e-9);
    }

    #[test]
    fn point_at_range_is_ignored_on_differential() {
        let params = with_point_at(path(&[Some(0.0), Some(0.0)], &[]), Some(1), None);
        assert!(calculate_adjusted_headings(&params, DriveType::Differential).is_ok());
        let params = with_point_at(path(&[Some(0.0), Some(0.0)], &[]), None, None);
        assert_conflict(&params, DriveType::Differential, 1);
    }
}
