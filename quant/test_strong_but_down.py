from quant import strong_but_down as sbd


def test_strong_needs_ranked_cap_profit_and_sales_not_shrinking():
    assert sbd.is_strong(True, 12e9, 1.0, 0.0)
    assert not sbd.is_strong(False, 12e9, 1.0, 0.1)
    assert not sbd.is_strong(True, 9e9, 1.0, 0.1)
    assert not sbd.is_strong(True, 12e9, -1.0, 0.1)
    assert not sbd.is_strong(True, 12e9, 1.0, -0.01)
    assert not sbd.is_strong(True, None, 1.0, 0.1)


def test_down_is_15_to_60_percent_below_high_and_under_10_month_average():
    rising_then_fall = [100, 110, 120, 130, 140, 150, 150, 145, 140, 130, 125, 120]
    assert sbd.is_down(rising_then_fall)  # 20% below 150, under its 10-month average
    assert not sbd.is_down([100] * 11 + [90])  # only 10% below
    assert not sbd.is_down([100] * 11 + [30])  # 70% below: too far
    assert not sbd.is_down([None] * 3 + [100] * 8 + [80])  # only 9 closes
    up = [50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 160, 130]
    assert sbd.dip(up)[0] < -0.15 and sbd.is_down(up) == (130 < sum(up[-10:]) / 10)


def test_order_is_ranked_then_deeper_fall():
    assert sbd.order({"A": (3, -0.2), "B": (1, -0.2), "C": (3, -0.4)}) == ["B", "C", "A"]
