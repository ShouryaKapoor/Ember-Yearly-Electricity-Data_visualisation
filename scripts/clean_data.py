from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data_org" / "release_generation_yearly_global.csv"
OUT = ROOT / "data_cleaned" / "electricity_clean.csv"

YEAR_MIN, YEAR_MAX = 2000, 2024   # 2000 = first year most countries have; 2025 only covers ~95 countries

SOURCES = {
    "Coal": "coal", "Gas": "gas", "Other fossil": "other_fossil",
    "Nuclear": "nuclear", "Hydro": "hydro", "Wind": "wind", "Solar": "solar",
    "Bioenergy": "bioenergy", "Other renewables": "other_renewables",
}
META = ["Area", "ISO 3 code", "Continent", "Ember region", "EU member", "OECD member", "G20 member"]


def load() -> pd.DataFrame:
    df = pd.read_csv(RAW)
    df = df[(df["Area type"] == "Country or economy") & df["Year"].between(YEAR_MIN, YEAR_MAX)]
    return df


def build_wide(df: pd.DataFrame) -> pd.DataFrame:
    keys = ["Area", "Year"]

    # Generation per source, one column each
    gen = (df[df["Electricity source"].isin(SOURCES)]
           .pivot_table(index=keys, columns="Electricity source", values="Generation (TWh)", aggfunc="first")
           .rename(columns=SOURCES).fillna(0.0))

    # Totals and shares from Ember's aggregate rows
    agg = df[df["Is aggregated source"]].set_index(keys + ["Electricity source"])
    def pick(source, col, name):
        return agg.xs(source, level="Electricity source")[col].rename(name)

    totals = pd.concat([
        pick("Total generation", "Generation (TWh)", "total_twh"),
        pick("Demand", "Generation (TWh)", "demand_twh"),
        pick("Total generation", "Emissions (MtCO2e)", "emissions_mt"),
        pick("Total generation", "Emissions intensity (gCO2e/kWh)", "intensity"),
        pick("Clean", "Share of generation (%)", "clean_share"),
        pick("Renewables", "Share of generation (%)", "renewables_share"),
        pick("Fossil", "Share of generation (%)", "fossil_share"),
    ], axis=1)

    # Country attributes
    meta = df.drop_duplicates("Area").set_index("Area")[META[1:]]
    meta.columns = ["iso3", "continent", "region", "eu", "oecd", "g20"]

    wide = gen.join(totals, how="inner").reset_index().join(meta, on="Area")
    wide = wide.rename(columns={"Area": "country", "Year": "year"})

    # Flags so the viz can fade countries instead of dropping them.
    # small_system uses the peak, so it doesn't flicker during the animation.
    wide["small_system"] = wide.groupby("country")["total_twh"].transform("max") < 1.0
    wide["last_year"] = wide.groupby("country")["year"].transform("max")
    return wide


def main():
    wide = build_wide(load())
    wide = wide.sort_values(["country", "year"]).round(3)
    OUT.parent.mkdir(exist_ok=True)
    wide.to_csv(OUT, index=False)
    print(f"Wrote {OUT.name}: {len(wide):,} rows, {wide.country.nunique()} countries, "
          f"{wide.year.min()}-{wide.year.max()}, {wide.shape[1]} columns")


if __name__ == "__main__":
    main()
