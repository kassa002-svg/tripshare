import Dropdown from "./DropdownLogin.tsx";
import {useSession} from "../Session.tsx";

export default function ProfileNavbar() {
  const { user } = useSession();

  if (!user) {
    return (
      <div className="profileNavBar">
        <a href="/">
          <h2 className="text-xl font-semibold starting:opacity-0 transition-opacity duration-500">TripShare</h2>
        </a>
        <a href="/signup" className="hover:underline starting:opacity-0 transition-opacity duration-500">
          Sign up
        </a>
      </div>
    );
  }

  return (
    <div className="profileNavBar">
      <a href="/">
        <h2 className="text-xl font-semibold starting:opacity-0 transition-opacity duration-500">TripShare</h2>
      </a>
      <div className="flex flex-row items-center gap-4">
        <a href="/map" className="starting:opacity-0 transition-opacity duration-500 hover:underline">
          Map
        </a>
        <a href="/feed" className="starting:opacity-0 transition-opacity duration-500 hover:underline">
          Feed
        </a>
        <a href="/friends" className="starting:opacity-0 transition-opacity duration-500 hover:underline">
          Friends
        </a>
        {/*<button type="button" className="profileCircle"></button>*/}
        <Dropdown avatar={user.avatar}/>
      </div>
    </div>
  );
}
