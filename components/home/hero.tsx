import { LogoInner } from "../logo";
import { MetaBalls } from "../meta-balls";
import { SearchForm } from "../search-form";

export function Hero({
  popular,
  searchMode = "keywords",
  showCamera = false,
}: {
  popular: string[];
  searchMode?: string;
  showCamera?: boolean;
}) {
  return (
    <section className="relative mx-auto grid max-w-7xl items-center px-5 pb-16 sm:px-8 lg:min-h-[calc(100dvh-5rem)] lg:grid-cols-[1.35fr_1fr] lg:pb-24">
      <div className="relative mx-auto mt-8 h-[19rem] w-full max-w-[34rem] lg:mt-0 sm:h-[26rem] lg:order-2 lg:h-[34rem]">
        <MetaBalls page core={0.74} />
        <div className="absolute inset-0 flex items-center justify-center">
          <LogoInner className="w-44 sm:w-60 lg:w-[19rem]" />
        </div>
      </div>

      <div className="relative min-w-0">
        <h1 className="zune-title !text-[clamp(4rem,11vw,10rem)] !leading-[0.84]">
          Find
          <br />
          something
          <br />
          sticky.
        </h1>

        <p className="mt-5 max-w-xl text-base leading-7 text-secondary sm:text-lg">
          A growing library of stickers, reactions, weird little things, and
          other perfectly reasonable uses of the internet.
        </p>

        <SearchForm
          className="mt-7"
          popular={popular}
          searchMode={searchMode}
          showCamera={showCamera}
        />
      </div>
    </section>
  );
}
