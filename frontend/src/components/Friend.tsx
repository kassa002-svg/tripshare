import { useEffect, useState, type FormEvent } from "react";
import "../index.css";
import ProfileNavbar from "./ProfileNavbar";
import { API_BASE } from "../apiBase";

type PublicUser = {
    id: string;
    displayName: string;
    avatar: string | null;
    bio: string;
};

type FriendsResponse = {
    searchResults: PublicUser[];
    following: PublicUser[];
    followers: PublicUser[];
};

function UserList({ users }: { users: PublicUser[] }) {
    if (users.length === 0) return <p className="mt-3 text-sm text-gray-600">No travelers yet.</p>;

    return (
        <ul className="mt-3 space-y-2 text-gray-900">
            {users.map((user) => (
                <li key={user.id}>
                    <a href={`/profile/${user.id}`} className="font-medium text-gray-900 hover:underline">{user.displayName}</a>
                </li>
            ))}
        </ul>
    );
}

export function Friend() {
    const [searchText, setSearchText] = useState("");
    const [friends, setFriends] = useState<FriendsResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    async function loadFriends(search = "") {
        setLoading(true);
        setError("");
        try {
            const response = await fetch(`${API_BASE}/api/users/friends?search=${encodeURIComponent(search)}`, {
                credentials: "include",
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Could not load friends");
            setFriends(data as FriendsResponse);
        } catch (requestError) {
            setError(requestError instanceof Error ? requestError.message : "Could not load friends");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        void loadFriends();
    }, []);

    function searchUsers(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        void loadFriends(searchText.trim());
    }

    return (
        <div className="min-h-screen bg-gray-50">
            <ProfileNavbar />
            <main className="mx-auto max-w-3xl px-4 py-8 text-gray-900">
                <h1 className="text-3xl font-bold text-gray-950">Friends</h1>
                <form onSubmit={searchUsers} className="mt-6 flex gap-2">
                    <label htmlFor="friend-search" className="sr-only">Search travelers</label>
                    <input id="friend-search" value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search by display name" className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-3 py-2 text-gray-900 placeholder:text-gray-400" />
                    <button type="submit" className="rounded bg-gray-950 px-4 py-2 text-white hover:bg-white hover:text-black duration-200 cursor-pointer border-black border-1">Search</button>
                </form>
                {loading && <p className="mt-6">Loading</p>}
                {error && <p className="mt-6" role="alert">{error}</p>}
                {!loading && !error && friends && (
                    <div className="mt-8 grid gap-8 sm:grid-cols-3">
                        <section className="text-gray-900">
                            <h2 className="text-xl font-semibold text-gray-950">Search results</h2>
                            <UserList users={friends.searchResults} />
                        </section>
                        <section className="text-gray-900">
                            <h2 className="text-xl font-semibold text-gray-950">Following</h2>
                            <UserList users={friends.following} />
                        </section>
                        <section className="text-gray-900">
                            <h2 className="text-xl font-semibold text-gray-950">Followers</h2>
                            <UserList users={friends.followers} />
                        </section>
                    </div>
                )}
            </main>
        </div>
    );
}

export default Friend;
