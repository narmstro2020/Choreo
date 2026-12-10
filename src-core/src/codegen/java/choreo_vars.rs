use crate::{
    codegen::{VARS_FILENAME, validate_name::validate_name},
    spec::project::{Dimension, PoseVariable, ProjectFile, RegionVariable, Variable},
};

struct JavaUnitData {
    java_type: &'static str,
    base_unit: &'static str,
}
impl From<Dimension> for Option<JavaUnitData> {
    fn from(dimension: Dimension) -> Option<JavaUnitData> {
        match dimension {
            Dimension::Number => None,
            Dimension::Length => Some(JavaUnitData {
                java_type: "Distance",
                base_unit: "Meters",
            }),
            Dimension::LinVel => Some(JavaUnitData {
                java_type: "LinearVelocity",
                base_unit: "MetersPerSecond",
            }),
            Dimension::LinAcc => Some(JavaUnitData {
                java_type: "LinearAcceleration",
                base_unit: "MetersPerSecondPerSecond",
            }),
            Dimension::Angle => Some(JavaUnitData {
                java_type: "Angle",
                base_unit: "Radians",
            }),
            Dimension::AngVel => Some(JavaUnitData {
                java_type: "AngularVelocity",
                base_unit: "RadiansPerSecond",
            }),
            Dimension::AngAcc => Some(JavaUnitData {
                java_type: "AngularAcceleration",
                base_unit: "RadiansPerSecondPerSecond",
            }),
            Dimension::Time => Some(JavaUnitData {
                java_type: "Time",
                base_unit: "Seconds",
            }),
            Dimension::Mass => Some(JavaUnitData {
                java_type: "Mass",
                base_unit: "Kilograms",
            }),
            Dimension::Torque => Some(JavaUnitData {
                java_type: "Torque",
                base_unit: "NewtonMeters",
            }),
            Dimension::MoI => Some(JavaUnitData {
                java_type: "MomentOfInertia",
                base_unit: "KilogramSquareMeters",
            }),
        }
    }
}

fn format_variable(name: &String, variable: &Variable) -> String {
    let val = (variable.var.val * 1e7).round() / 1e7;
    let opt_unit_data: Option<JavaUnitData> = Option::<JavaUnitData>::from(variable.dimension);
    let def = match opt_unit_data {
        Some(JavaUnitData {
            java_type,
            base_unit,
        }) => format!("public static final {java_type} {name} = Units.{base_unit}.of({val});"),
        None => format!("public static final double {name} = {val};"),
    };
    let err_msg = match validate_name(name) {
        Ok(_) => String::new(),
        Err(e) => e.javadoc_comment() + "    ",
    };
    format!("    {err_msg}{def}")
}

fn format_pose_variable(name: &String, variable: &PoseVariable) -> String {
    let x = (variable.x.val * 1e7).round() / 1e7;
    let y = (variable.y.val * 1e7).round() / 1e7;
    let rot = (variable.heading.val * 1e7).round() / 1e7;
    let value: String = format!("new Pose2d({x}, {y}, Rotation2d.fromRadians({rot}))");
    let err_msg = match validate_name(name) {
        Ok(_) => String::new(),
        Err(e) => e.javadoc_comment() + "        ",
    };
    format!("        {err_msg}public static final Pose2d {name} = {value};")
}

fn format_region_variable(name: &String, variable: &RegionVariable) -> String {
    let round = |value: f64| (value * 1e7).round() / 1e7;
    let left = round(variable.x.val);
    let bottom = round(variable.y.val);
    let right = round(variable.x.val + variable.w.val);
    let top = round(variable.y.val + variable.h.val);
    let err_msg = match validate_name(name) {
        Ok(_) => String::new(),
        Err(e) => e.javadoc_comment() + "        ",
    };
    format!(
        "        {err_msg}public static final Rectangle2d {name} = new Rectangle2d(new Translation2d({left}, {bottom}), new Translation2d({right}, {top}));"
    )
}

pub fn vars_file_contents(project: &ProjectFile, package_name: String) -> String {
    let variable_defs = project
        .variables
        .expressions
        .iter()
        .map(|(name, variable)| format_variable(name, variable))
        .collect::<Vec<String>>()
        .join("\n");
    let pose_variables = project
        .variables
        .poses
        .iter()
        .map(|(name, variable)| format_pose_variable(name, variable))
        .collect::<Vec<String>>();
    let pose_variable_defs = pose_variables.join("\n");
    let pose_imports = if pose_variables.is_empty() {
        ""
    } else {
        "import org.wpilib.math.geometry.Pose2d;
import org.wpilib.math.geometry.Rotation2d;"
    };
    let region_variables = project
        .variables
        .regions
        .iter()
        .map(|(name, variable)| format_region_variable(name, variable))
        .collect::<Vec<String>>()
        .join("\n");
    let (region_imports, region_class) = if region_variables.is_empty() {
        ("", String::new())
    } else {
        (
            "\nimport org.wpilib.math.geometry.Rectangle2d;
import org.wpilib.math.geometry.Translation2d;",
            format!("\n\n    public static final class Regions {{\n{region_variables}\n    }}"),
        )
    };
    format!(
        r#"// spotless:off
package {package_name};
{pose_imports}{region_imports}
import org.wpilib.units.Units;
import org.wpilib.units.measure.*;

/**
 * Generated file containing variables defined in Choreo.
 * DO NOT MODIFY THIS FILE YOURSELF; instead, change these values
 * in the Choreo GUI.
 */
public final class {VARS_FILENAME} {{
{variable_defs}

    public static final class Poses {{
{pose_variable_defs}
    }}{region_class}
}}
// spotless:on
"#
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::spec::Expr;

    fn generate(regions: &[(&str, [f64; 4])]) -> String {
        let meters = |val: f64| Expr::new(&format!("{val} m"), val);
        let mut project = ProjectFile::default();
        for (name, [x, y, w, h]) in regions {
            let region = RegionVariable {
                x: meters(*x),
                y: meters(*y),
                w: meters(*w),
                h: meters(*h),
            };
            project.variables.regions.insert(name.to_string(), region);
        }
        vars_file_contents(&project, "frc.robot".to_string())
    }

    #[test]
    fn regions_are_rectangles() {
        let java = generate(&[("reef", [3.0, 2.5, 0.1, 0.2])]);
        assert!(java.contains("import org.wpilib.math.geometry.Rectangle2d;"));
        assert!(java.contains(
            "public static final Rectangle2d reef = new Rectangle2d(new Translation2d(3, 2.5), new Translation2d(3.1, 2.7));"
        ), "{java}");
    }

    #[test]
    fn no_regions_class_without_regions() {
        let java = generate(&[]);
        assert!(!java.contains("Regions") && !java.contains("Rectangle2d"));
    }
}
