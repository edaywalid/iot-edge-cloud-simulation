"""Tests of the statistics and warnings behind the report."""
import report


def runs(values, metric="latency_mean_ms", problems=""):
    return {("S1", "cloud"): [{metric: v, "seed": i, "rep": i + 1, "problems": problems} for i, v in enumerate(values)]}


def test_mean_and_sample_standard_deviation():
    assert report.stats(runs([2.0, 4.0, 6.0]), "S1", "cloud", "latency_mean_ms") == (4.0, 2.0)
    assert report.stats(runs([5.0]), "S1", "cloud", "latency_mean_ms") == (5.0, None)
    assert report.stats(runs([None]), "S1", "cloud", "latency_mean_ms") is None
    assert report.stats(runs([]), "S1", "edge", "latency_mean_ms") is None


def test_number_format():
    assert report.show((24.6321, 0.31)) == "24.6 ± 0.3"
    assert report.show((0.412, 0.034)) == "0.41 ± 0.03"
    assert report.show((24167.8, 12.4)) == "24168 ± 12"
    assert report.show((5.0, None)) == "5.00"
    assert report.show((0.0, 0.0)) == report.show((0.0, None)) == "0"
    assert report.show(None) == "n/a"


def test_warnings_until_ten_good_repetitions():
    def about_cloud(r):
        return [w for w in report.warnings(r, ["S1"]) if "cloud" in w]
    assert about_cloud(runs([1.0] * 10)) == []
    assert about_cloud(runs([1.0] * 9)) == ["S1 cloud: 9 of 10 repetitions"]
    assert len(about_cloud(runs([1.0] * 10, problems="devices sent late"))) == 10
