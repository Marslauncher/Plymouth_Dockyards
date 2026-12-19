# Plymouth Dockyards

An interactive ownership atlas for Plymouth, England. The 19 December 2026 edition connects **50 property, company and investor entries** with **41 mapped locations**. Each point links to its location evidence and the relevant ownership records.

[Open the live atlas](https://marslauncher.github.io/Plymouth_Dockyards/)

## Explore

- Pan, pinch or zoom the map. Numbered groups expand as you zoom. Use the area selector to focus on a waterfront district.
- In the map layer menu, switch between colours for the use of a place and colours for connected countries. Multi-country rings have equal sectors.
- Select a location or search for a company. Country and interest filters work together, so a country linked through a shareholder does not appear as the freeholder.
- Use **Countries** to see how many distinct locations each country or pooled fund connects to. **Register** provides the evidence and source links for every entry.
- Select **Theme** for light, dark or device colours. A manual selection is remembered in the current browser. The map changes colour with the page.
- Open a place and select **Copy link** to share its current filters and selection. On a keyboard, use the location list or map markers, press **/** to search and **Escape** to dismiss the current panel.

## Download or open offline

Download the repository ZIP, extract it and open **index.html** in a modern browser. The map, filters, evidence text, local cartography and themes work without an internet connection. External source links need connectivity. The site uses plain HTML, CSS and JavaScript with a local copy of Leaflet. It has no API keys, tracking scripts or remote map tiles.

| Material | File |
| --- | --- |
| Google Earth / Google My Maps overlay | [Plymouth_Dockyards.kml](data/Plymouth_Dockyards.kml) |
| WGS 84 point features for GIS | [places.geojson](data/places.geojson) |
| Ownership records, sources and cross-references | [ownership.json](data/ownership.json) |
| Spreadsheet-friendly register | [ownership.csv](data/ownership.csv) |
| Original source report | [Plymouth_Dockyard_Ownership.html](Plymouth_Dockyard_Ownership.html) |
| Attribution and data sources | [DATA-NOTICES.txt](DATA-NOTICES.txt) |

## Interpreting the points

A building reference locates an identified structure. A site reference may identify an estate, terrace, marina or basin. An approximate point can use a postcode, a nearby geographic reference or a published site diagram. District-level interests share a named neighbourhood reference. The location method and supporting sources travel with the GeoJSON and KML.

The atlas describes different rights at the same site, including freehold, leasehold, operations, group structure and equity. Prospective investments have a separate interest category. Map locations are distinct references, and several countries can count the same location. Neither counts nor pin positions measure property area. Registered title plans are needed to establish legal extents.

## Data and maintenance

- The original source report supplies the company and ownership entries. The canonical locations and links to register IDs are in `data/places.geojson`.
- To rebuild the ownership JSON, CSV, browser catalogue and KML after an edit, run `python3 tools/build_atlas.py`. It uses the Python standard library and validates the joins.
- The map uses an embedded local extract from OS VectorMap District, tile SX. To refresh it, download the SX ESRI shapefile ZIP from Ordnance Survey and run `python3 tools/build_basemap.py /path/to/vmdvec_sx.zip` with GDAL's Python bindings and pyproj installed.
- To preview over HTTP, run `python3 -m http.server 8000` from this directory and open `http://localhost:8000/`. GitHub Pages publishes directly from the root of `main`.

To run the browser and GIS checks, install Playwright for Python and its Chromium browser, then run `python3 tools/test_atlas.py`. An existing Chrome for Testing binary can be selected with `--chromium /path/to/chrome`. The checks cover all place links, exports, country and interest combinations, both colour themes, mobile layout and the offline viewer.
