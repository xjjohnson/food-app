import { RoleGate } from '../../components/RoleGate';
import { SignedIn } from '../../components/SignedIn';
import { MakeJarsScreen } from '../../screens/MakePages';

export default function MakeJars() {
  return (
    <SignedIn>
      <RoleGate need="inventory">
        <MakeJarsScreen />
      </RoleGate>
    </SignedIn>
  );
}
