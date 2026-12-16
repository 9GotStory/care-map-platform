import { useLocation, useNavigate } from 'react-router';

/** Where the app is now, and the browser's way back, for a test to read and press. */
export const Address = () => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="address">{pathname + search}</output>
      <button type="button" onClick={() => void navigate(-1)}>
        back
      </button>
    </>
  );
};
