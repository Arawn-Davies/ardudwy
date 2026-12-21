"""A failed command says by its exit status whether running it again could help (scripts/until-done.sh stops on 3)."""

import urllib.error

import pytest

from ardudwy_pipeline.__main__ import EXIT_FIXED, exit_status_of


@pytest.mark.parametrize("error", [KeyError("x"), ValueError("bad"), AssertionError(), TypeError("t"), ZeroDivisionError()])
def test_a_mistake_in_the_code_or_the_data_is_the_same_next_time(error):
    assert exit_status_of(error) == EXIT_FIXED == 3


@pytest.mark.parametrize("error", [urllib.error.URLError("down"), TimeoutError(), ConnectionResetError(), OSError("disk busy")])
def test_a_network_or_input_output_failure_might_pass_next_time(error):
    assert exit_status_of(error) == 1


def test_a_world_over_its_budgets_is_the_same_next_time():
    assert exit_status_of(SystemExit("1 file(s) over their size budgets")) == EXIT_FIXED
