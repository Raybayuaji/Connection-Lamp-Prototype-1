"""Lets `pio test` read the plain PASS/FAIL lines printed by the test programs."""
import re

from platformio.test.result import TestCase, TestStatus
from platformio.test.runners.base import TestRunnerBase


class CustomTestRunner(TestRunnerBase):
    def on_testing_line_output(self, line):
        super().on_testing_line_output(line)
        m = re.match(r"^(PASS|FAIL) (\S+)(.*)", line.strip())
        if m:
            status = TestStatus.PASSED if m[1] == "PASS" else TestStatus.FAILED
            self.test_suite.add_case(TestCase(m[2], status, message=m[3].strip() or None))
        if line.startswith("DONE"):
            self.test_suite.on_finish()
