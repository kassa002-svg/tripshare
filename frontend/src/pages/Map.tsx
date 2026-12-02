import { useState, useEffect } from "react";
import { APIProvider, InfoWindow, Map, useMap, useMapsLibrary, type MapMouseEvent, } from "@vis.gl/react-google-maps";
import type { CreateItineraryBody, Itinerary, ItineraryImage, NewItineraryItem } from "../../../backend/models/Itinerary";
import { API_BASE } from "@/apiBase";
import ProfileNavbar from "@/components/ProfileNavbar";
import "./Map.css";
import { toLatLng } from "../../../backend/models/geo";
import ItineraryImagePicker from "@/components/ItineraryImagePicker";

function readApiKey(): string | undefined {
  try {
    return process.env.BUN_PUBLIC_GOOGLE_MAPS_API_KEY;
  } catch {
    return undefined;
  }
}

const API_KEY = readApiKey();
const MIN_SEARCH_ZOOM = 14;

export default function MapPage() {
  if (!API_KEY) {
    return (
      <main>
        <ProfileNavbar />
        <h1>Map</h1>
        <p>
          BUN_PUBLIC_GOOGLE_MAPS_API_KEY is missing. Add it to tripshare/.env, then restart.
        </p>
      </main>
    );
  }

  return (
    <div className = "map-screen">
      <ProfileNavbar />
      <APIProvider apiKey={API_KEY}>
        <ItineraryBuilder/>
      </APIProvider>
    </div>
  );
}

type Panel = "closed" | "builder" | "search" | "owned";
type placePhoto = {url: string; author: string; authorUrl: string | null};

function ItineraryBuilder() {
  const placesLib = useMapsLibrary("places");
  const [selected, setSelected] = useState<NewItineraryItem | null>(null);
  const [stops, setStops] = useState<NewItineraryItem[]>([]);
  const [title, setTitle] = useState("");
  const [panel, setPanel] = useState<Panel>("closed");
  const [error, setError] = useState("");
  const [results, setResults] = useState<Itinerary[]>([]);
  const [searchMessage, setSearchMessage] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<placePhoto | null>(null);
  const [existingImages, setExistingImages] = useState<ItineraryImage[]>([]);
  const [newImages, setNewImages] = useState<string[]>([]);
  const [description, setDescritpion] = useState("");

  const map = useMap();

  async function handleMapClick(event: MapMouseEvent) {
    const { placeId, latLng } = event.detail;
    if (!placeId || !latLng) {
      setSelected(null);
      return;
    }

    event.stop();
    if (!placesLib) return;

    const place = new placesLib.Place({ id: placeId });
    await place.fetchFields({
      fields: ["displayName", "formattedAddress", "location", "primaryType", "photos"],
    });

    setSelected({
      placeId,
      name: place.displayName ?? "Unnamed place",
      address: place.formattedAddress ?? "",
      category: place.primaryType ?? null,
      description: "",
      location: place.location?.toJSON() ?? latLng,
    });

    const photo = place.photos?.[0];
    const author = photo?.authorAttributions[0];
    setSelectedPhoto(photo ? {
      url: photo.getURI({maxWidth: 400}),
      author: author?.displayName ?? "",
      authorUrl: author?.uri ?? null,
    } : null);
  }

  function addStop() {
    if (!selected) return;
    setStops([...stops, selected]);
    setSelected(null);
    setPanel("builder");
    setError("");
  }

  function removeStop(index: number){
    setStops(stops.filter((_, i) => i !== index));
    setError("");
  }

  function resetItinerary() {
    setStops([]);
    setTitle("");
    setExistingImages([]);
    setNewImages([]);
    setError("");
    setEditingId(null);
    setPanel("closed");
    setDescritpion("");
  }

  function startCustomize(itinerary: Itinerary){
    setStops(itinerary.items.map((item) => ({
      placeId: item.placeId,
      name: item.name,
      address: item.address,
      category: item.category,
      description: item.description,
      location: toLatLng(item.location),
    })));

    setTitle(itinerary.title);
    setDescritpion(itinerary.description);
    setExistingImages([]);
    setNewImages([]);
    setEditingId(null);
    setError("");
    setPanel("builder");
  }

  useEffect(() => {
    if (!map) return;

    const customizeId = new URLSearchParams(window.location.search).get("customize");
    if (!customizeId) return;

    window.history.replaceState(null, "", "/map");

    (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/itineraries/${encodeURIComponent(customizeId)}`);
        const data = await res.json();

        if(!res.ok){
          setPanel("builder");
          setError(data.error ?? "Could not load that itinerary.");
          return;
        }

        const itinerary = data as Itinerary;
        startCustomize(itinerary);

        const firstStop = itinerary.items[0];
        if(firstStop){
          map.panTo(toLatLng(firstStop.location));
        }
      } catch {
        setPanel("builder");
        setError("Could not reach the backend.");
      }
    })();
  }, [map]);

  async function openSearch() {
    resetItinerary();
    setPanel("search");
    setResults([]);

    const zoom = map?.getZoom();
    const bounds = map?.getBounds()?.toJSON();
    if (zoom < MIN_SEARCH_ZOOM) {
      setSearchMessage("Zoom in more to find itineraries in the area.");
      return;
    }

    const params = new URLSearchParams({
      north: String(bounds.north),
      south: String(bounds.south),
      east: String(bounds.east),
      west: String(bounds.west),
    });

    try{
      const res = await fetch(`${API_BASE}/api/itineraries/nearby?${params}`);
      const data = await res.json();

      if (!res.ok) {
        setSearchMessage(data.error ?? "Could not search this area.");
        return;
      }

      const found = data as Itinerary[];
      setResults(found);
      setSearchMessage(found.length === 0 ? "No itineraries in this area yet." : "");
    } catch {
      setSearchMessage("Could not reach the backend.");
    }
  }

  async function openOwned(){
    resetItinerary();
    setPanel("owned");
    setResults([]);
    setSearchMessage("Loading");

    try {
      const res = await fetch(`${API_BASE}/api/itineraries/owned`, {
        credentials: "include",
      });
      const data = await res.json();

      if (res.status === 401) {
        setSearchMessage("Log in to see your itineraries.");
        return;
      }
      if (!res.ok) {
        setSearchMessage(data.error ?? "Could not load your itineraries.");
        return;
      }

      const found = data as Itinerary[];
      setResults(found);
      setSearchMessage(found.length === 0 ? "You have no saved itineraries." : "");
    } catch {
      setSearchMessage("Could not reach the backend.");
    }
  }

  function startEdit(itinerary: Itinerary){
    setStops(itinerary.items.map((item) => ({
      placeId: item.placeId,
      name: item.name,
      address: item.address,
      category: item.category,
      description: item.description,
      location: toLatLng(item.location),
    })));

    setTitle(itinerary.title);
    setDescritpion(itinerary.description);
    setExistingImages(itinerary.images ?? []);
    setNewImages([]);
    setEditingId(itinerary.id);
    setError("");
    setPanel("builder");
  }

  async function deleteItinerary(id: string){
    try {
      const res = await fetch(`${API_BASE}/api/itineraries/${id}/map`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!res.ok) {
        const data = await res.json();
        setSearchMessage(data.error ?? "Could not delete the itinerary.");
        return;
      }

      const remaining = results.filter((itinerary) => itinerary.id !== id);
      setResults(remaining);
      setSearchMessage(remaining.length === 0 ? "You have no saved itineraries." : "");
    } catch {
      setSearchMessage("Could not reach the backend.");
    }
  }

  async function saveItinerary() {
    if (title.trim() === "") {
      setError("Please give your itinerary a title.");
      return;
    }

    const images = editingId ? [...existingImages, ...newImages] : newImages;
    const body: CreateItineraryBody = {
      title: title.trim(),
      description: description.trim(),
      items: stops,
      images,
    };

    const url = editingId
      ? `${API_BASE}/api/itineraries/${editingId}/map`
      : `${API_BASE}/api/itineraries`;

    try {
      const res = await fetch(url, {
        method: editingId ? "PATCH" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();

      if (res.status === 401) {
        setError("You need to be logged in to save an itinerary.");
        return;
      }
      if (!res.ok) {
        setError(data.error ?? "Could not save the itinerary.");
        return;
      }

      if(editingId){
        openOwned();
      } else{
        resetItinerary();
      }

    } catch {
      setError("Could not reach the backend.");
    }
  }

  return (
    <div className="map-page">
      <div className="map-area">
        <Map
          defaultZoom={17}
          defaultCenter={{lat: 33.9737, lng: -117.3281}}
          onClick={handleMapClick}
          style={{ width: "100%", height: "100%" }}
        >
          {selected && (<PlacePopup place={selected} photo={selectedPhoto} onAdd={addStop} onClose={() => setSelected(null)} />)}
        </Map>

        <div className="map-buttons">
          <button className="btn-primary map-btn" onClick={openOwned}>
            My Itineraries
          </button>
          <button className="btn-primary map-btn" onClick={openSearch}>
            Search Nearby
          </button>
        </div>
      </div>

      {panel === "builder" && (<ItinerarySidebar heading={editingId ? "Edit itinerary" : "New itinerary"}
          title={title} stops={stops} existingImages={existingImages} newImages={newImages} error={error}
          onTitleChange={(newTitle) => {
            setTitle(newTitle);
            setError("");
          }}
          description={description}
          onDescriptionChange={setDescritpion}
          onRemoveStop={removeStop}
          onSave={saveItinerary}
          onClose={resetItinerary}
          onExistingImagesChange={setExistingImages}
          onNewImagesChange={setNewImages}
        />
      )}

      {panel === "search" && (<SearchSidebar heading = "Itineraries in this area"
          results={results}
          message={searchMessage}
          onClose={() => setPanel("closed")}
          onCustomize={startCustomize}
        />
      )}

      {panel === "owned" && (<SearchSidebar heading="My itineraries"
          results={results} 
          message={searchMessage}
          onClose={() => setPanel("closed")}
          onEdit={startEdit}
          onDelete={deleteItinerary}
        />
      )}
    </div>
  );
}

type PlacePopupProps = {
  place: NewItineraryItem;
  onAdd: () => void;
  onClose: () => void;
  photo: placePhoto | null;
};

function PlacePopup({ place, photo, onAdd, onClose }: PlacePopupProps) {
  return (
    <InfoWindow position={place.location} headerDisabled>
      <div className="place-popup">
        <div className="place-popup-header">
          <div>
            <p className="place-popup-name">{place.name}</p>
            <p className="place-popup-address">{place.address}</p>
          </div>
        </div>

        {photo && (
          <>
            <img className="place-popup-photo" src={photo.url} alt={place.name} />
            {photo.author && (
              <p className="place-popup-credit">
                Photo:{" "}
                {photo.authorUrl ? (
                  <a href={photo.authorUrl} target="_blank" rel="noreferrer">
                    {photo.author}
                  </a>
                ) : (
                  photo.author
                )}
              </p>
            )}
          </>
        )}

        <div className="search-card-actions">
          <button className="btn-primary" onClick={onAdd}>
            Add to Itinerary
          </button>
        </div>
      </div>
    </InfoWindow>
  );
}

type ItinerarySidebarProps = {
  heading: string;
  title: string;
  stops: NewItineraryItem[];
  existingImages: ItineraryImage[];
  newImages: string[];
  error: string;
  onTitleChange: (title: string) => void;
  onSave: () => void;
  onClose: () => void;
  onRemoveStop: (index: number) => void;
  onExistingImagesChange: (images: ItineraryImage[]) => void;
  onNewImagesChange: (images: string[]) => void;
  description: string;
  onDescriptionChange: (description: string) => void;
};

function ItinerarySidebar({ heading, title, description, stops, existingImages, newImages, error, onDescriptionChange, onRemoveStop, onTitleChange, onSave, onClose, onExistingImagesChange, onNewImagesChange }: ItinerarySidebarProps) {
  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <h2 className="sidebar-heading">{heading}</h2>
        <button className="btn-close" onClick={onClose}>
          Close
        </button>
      </div>

      <input
        className="sidebar-title-input"
        placeholder="Title"
        value={title}
        onChange={(e) => onTitleChange(e.target.value)}
      />

      <ol className="sidebar-stops">
        {stops.map((stop, index) => (
          <li key={index}>
            <div className="sidebar-stop">
              <span>{stop.name}</span>
              <button
                className="btn-remove"
                onClick={() => onRemoveStop(index)}
                > &times; </button>
            </div>
          </li>
        ))}
      </ol>

      <ItineraryImagePicker
        existingImages={existingImages}
        newImages={newImages}
        onExistingImagesChange={onExistingImagesChange}
        onNewImagesChange={onNewImagesChange}
      />

      <textarea
        className="sidebar-description-input"
        placeholder="Add a description to your itinerary for other users to see!"
        value={description}
        rows={4}
        maxLength={500}
        onChange={(e) => onDescriptionChange(e.target.value)}
      />

      <button className="btn-primary btn-full" onClick={onSave}>
        Save Itinerary
      </button>

      {error && <p className="sidebar-error">{error}</p>}
    </aside>
  );
}

type SearchSidebarProps = {
  heading: string;
  results: Itinerary[];
  message: string;
  onClose: () => void;
  onEdit?: (itinerary: Itinerary) => void;
  onDelete?: (id: string) => void;
  onCustomize?: (itinerary: Itinerary) => void;
};

function SearchSidebar({ results, message, onClose, heading, onEdit, onDelete, onCustomize }: SearchSidebarProps) {
  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <h2 className="sidebar-heading">{heading}</h2>
        <button className="btn-close" onClick={onClose}>
          Close
        </button>
      </div>

      {message && <p className="sidebar-message">{message}</p>}

      <div className="search-list">
        {results.map((itinerary) => (
          <SearchCard key={itinerary.id} itinerary={itinerary} onEdit={onEdit} onDelete={onDelete} onCustomize={onCustomize} />
        ))}
      </div>
    </aside>
  );
}

type SearchCardProps = {
  itinerary: Itinerary;
  onEdit?: (Itinerary: Itinerary) => void;
  onDelete?: (id: string) => void;
  onCustomize?: (itinerary: Itinerary) => void;
};

function SearchCard({ itinerary, onEdit, onDelete, onCustomize }: SearchCardProps) {
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="search-card">
      <p className="search-card-title">{itinerary.title}</p>
      {itinerary.description && (
        <p className="search-card-description">{itinerary.description}</p>
      )}
      <ol className="sidebar-stops">
        {itinerary.items.map((item) => (
          <li key={item.id}>{item.name}</li>
        ))}
      </ol>

      {onEdit && onDelete && (
        <div className="search-card-actions">
          {confirming ? (
            <>
              <span className="search-card-confirm">Delete this itinerary?</span>
              <button className="btn-danger btn-small" onClick={() => onDelete?.(itinerary.id)}>
                Delete
              </button>
              <button className="btn-close btn-small" onClick={() => setConfirming(false)}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button className="btn-close btn-small" onClick={() => onEdit?.(itinerary)}>
                Edit
              </button>
              <button className="btn-danger btn-small" onClick={() => setConfirming(true)}>
                Delete
              </button>
            </>
          )}
        </div>
      )}

      {onCustomize && (
        <div className="search-card-actions">
          <button className="btn-close btn-small" onClick={() => onCustomize(itinerary)}>
            Customize
          </button>
        </div>
      )}
    </div>
  );
}
