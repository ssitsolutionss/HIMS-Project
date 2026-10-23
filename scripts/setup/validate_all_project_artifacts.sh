#!/bin/bash
# GSD Master Validation Script
# Runs all validators and reports overall status

total_errors=0
script_dir="$(dirname "$0")"

echo ""
echo "╔═══════════════════════════════════════════════════════╗"
echo "║         GSD ► RUNNING ALL VALIDATORS                  ║"
echo "╚═══════════════════════════════════════════════════════╝"
echo ""

# Run workflow validator
echo "▶ Running workflow validation..."
"$script_dir/validate_workflow_definitions.sh"
if [ $? -ne 0 ]; then ((total_errors++)); fi
echo ""

# Run skill validator
echo "▶ Running skill validation..."
"$script_dir/validate_skill_definitions.sh"
if [ $? -ne 0 ]; then ((total_errors++)); fi
echo ""

# Run subagent validator
echo "▶ Running subagent validation..."
"$script_dir/validate_agent_definitions.sh"
if [ $? -ne 0 ]; then ((total_errors++)); fi
echo ""

# Run template validator
echo "▶ Running template validation..."
"$script_dir/validate_template_definitions.sh"
if [ $? -ne 0 ]; then ((total_errors++)); fi
echo ""

# Run encoding validator
echo "▶ Running script encoding validation..."
"$script_dir/validate_script_file_encodings.sh"
if [ $? -ne 0 ]; then ((total_errors++)); fi
echo ""

# Summary
echo "╔═══════════════════════════════════════════════════════╗"
echo "║                    SUMMARY                            ║"
echo "╚═══════════════════════════════════════════════════════╝"
echo ""

if [ $total_errors -eq 0 ]; then
    echo "✅ All validators passed!"
    exit 0
else
    echo "❌ $total_errors validator(s) failed"
    exit 1
fi
