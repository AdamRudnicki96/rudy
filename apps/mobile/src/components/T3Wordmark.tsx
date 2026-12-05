import Svg, { Path } from "react-native-svg";

export function T3Wordmark(props: { readonly size: number }) {
  return (
    <Svg accessibilityLabel="Rudy" height={props.size} width={props.size} viewBox="2 6 58 58">
      <Path
        d="M31 13C20 13 12 22 12 33V43C12 54 20 61 31 61C42 61 50 54 50 43V33C50 22 42 13 31 13Z"
        fill="#FFF4E6"
        stroke="#9A3412"
        strokeWidth={4.5}
        strokeLinejoin="round"
      />
      <Path
        d="M12 34C8 28 11 22 17 20C17 12 24 9 30 14C36 8 44 12 43 20C51 20 54 28 50 35C46 32 43 31 40 32C36 28 31 27 27 31C22 29 17 30 12 34Z"
        fill="#E8622C"
        stroke="#9A3412"
        strokeWidth={4.5}
        strokeLinejoin="round"
      />
      <Path
        d="M18 38C21 35 24 35 27 38M35 38C38 35 41 35 44 38"
        stroke="#9A3412"
        strokeWidth={3.5}
        strokeLinecap="round"
      />
      <Path
        d="M21 45C21 43 23 42 24 42C26 42 28 43 28 45V46C28 48 26 49 24 49C23 49 21 48 21 46V45ZM34 45C34 43 36 42 38 42C40 42 41 43 41 45V46C41 48 40 49 38 49C36 49 34 48 34 46V45Z"
        fill="#9A3412"
      />
      <Path d="M25 54C29 58 34 58 38 54" stroke="#9A3412" strokeWidth={3.5} strokeLinecap="round" />
      <Path
        d="M9 39C5 38 5 43 9 45L12 46V35L9 39ZM53 39C57 38 57 43 53 45L50 46V35L53 39Z"
        fill="#F59E4B"
        stroke="#9A3412"
        strokeWidth={4}
        strokeLinejoin="round"
      />
    </Svg>
  );
}
