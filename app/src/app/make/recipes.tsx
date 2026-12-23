import { RoleGate } from '../../components/RoleGate';
import { SignedIn } from '../../components/SignedIn';
import { MakeRecipesScreen } from '../../screens/MakePages';

export default function MakeRecipes() {
  return (
    <SignedIn>
      <RoleGate need="production">
        <MakeRecipesScreen />
      </RoleGate>
    </SignedIn>
  );
}
